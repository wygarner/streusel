import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { loadConfig, type ApiConfig } from './config.js';
import type { JobRow } from './db.js';
import type { JobsRepo, NewJob } from './jobs/repo.js';
import { REQUIRED_SEPARATION_MODEL } from '@streusel/shared';

export function testConfig(
  env: Record<string, string> = {},
  storageDir = '/nonexistent',
): ApiConfig {
  return {
    ...loadConfig({ RELEASE: 'test-sha', ...env }),
    storageDir,
    tracksDir: storageDir,
    modelsDir: storageDir,
    logLevel: 'info',
  };
}

export async function writeReadyManifest(root: string) {
  await writeFile(
    join(root, 'manifest.json'),
    JSON.stringify({
      name: REQUIRED_SEPARATION_MODEL.name,
      files: REQUIRED_SEPARATION_MODEL.files.map(({ path, sha256 }) => ({ path, sha256 })),
    }),
  );
}

export async function tempStorageDir() {
  return mkdtemp(join(tmpdir(), 'streusel-api-'));
}

export async function listUploads(root: string): Promise<string[]> {
  try {
    return await readdir(join(root, 'uploads'));
  } catch {
    return [];
  }
}

export class MemoryJobsRepo implements JobsRepo {
  rows = new Map<string, JobRow>();
  failPing = false;

  async create(job: NewJob) {
    this.rows.set(job.id, {
      id: job.id,
      status: 'queued',
      stage: null,
      error: null,
      attempts: 0,
      locked_until: null,
      created_at: new Date(),
      started_at: null,
      finished_at: null,
      byte_size: job.byteSize,
      format: job.format,
      duration_sec: null,
      upload_key: job.uploadKey,
      result: null,
      imported_at: null,
    });
  }
  async get(id: string) {
    return this.rows.get(id);
  }
  async markImported(id: string) {
    const row = this.rows.get(id);
    if (!row) return 'not_found' as const;
    if (row.status !== 'succeeded') return 'not_ready' as const;
    if (row.imported_at) return 'already_imported' as const;
    row.imported_at = new Date();
    return 'ok' as const;
  }
  async clearUploadKeys(keys: string[]) {
    for (const row of this.rows.values()) {
      if (row.upload_key && keys.includes(row.upload_key)) row.upload_key = null;
    }
  }
  async ping() {
    if (this.failPing) throw new Error('db down');
  }
}

export function captureLogs() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  return { stream, lines };
}

/** A minimal RIFF/WAVE header followed by `size` bytes of silence. */
export function wavBytes(size = 1024): Buffer {
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(size + 4, 4);
  header.write('WAVE', 8, 'latin1');
  return Buffer.concat([header, Buffer.alloc(size)]);
}

export function multipart(filename: string, content: Buffer) {
  const boundary = '----streuseltestboundary';
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      'Content-Type: application/octet-stream\r\n\r\n',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([head, content, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}
