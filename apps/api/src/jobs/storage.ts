import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export interface UploadStorage {
  /** Writes the upload. Partial files are never visible under the final key and are removed on failure. */
  writeUpload(jobId: string, source: Readable): Promise<{ key: string; bytes: number }>;
  delete(key: string): Promise<void>;
}

const KEY_PATTERN = /^uploads\/[0-9a-f-]{36}$/;

/**
 * Uploads on a local directory shared with the worker (STORAGE_DIR). The API writes, the worker
 * reads and deletes, and both run a sweep for anything older than an hour.
 */
export class FsUploadStorage implements UploadStorage {
  constructor(private readonly root: string) {}

  async writeUpload(jobId: string, source: Readable) {
    const key = `uploads/${jobId}`;
    assertKey(key);
    await mkdir(join(this.root, 'uploads'), { recursive: true, mode: 0o700 });
    const finalPath = join(this.root, key);
    const partPath = `${finalPath}.part`;
    let bytes = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        bytes += chunk.length;
        cb(null, chunk);
      },
    });
    try {
      await pipeline(source, counter, createWriteStream(partPath, { mode: 0o600 }));
      await rename(partPath, finalPath);
      return { key, bytes };
    } catch (err) {
      await rm(partPath, { force: true });
      throw err;
    }
  }

  async delete(key: string) {
    assertKey(key);
    await rm(join(this.root, key), { force: true });
  }
}

function assertKey(key: string) {
  if (!KEY_PATTERN.test(key)) throw new Error('Invalid storage key');
}
