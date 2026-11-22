import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.js';
import { createDb } from '../db.js';
import { migrateToLatest } from '../migrate.js';
import { buildServer } from '../server.js';
import {
  listUploads,
  multipart,
  tempStorageDir,
  testConfig,
  wavBytes,
  writeReadyManifest,
} from '../test-helpers.js';
import { claimNextJob, MAX_ATTEMPTS, PostgresJobsRepo } from './repo.js';
import { FsUploadStorage } from './storage.js';
import { FsTrackStorage } from '../tracks/storage.js';

const db = createDb(loadConfig().databaseUrl);
const repo = new PostgresJobsRepo(db);

const newJob = (id = randomUUID()) => ({
  id,
  byteSize: 100,
  format: 'wav',
  uploadKey: `uploads/${id}`,
});

beforeAll(async () => {
  const { error } = await migrateToLatest(db);
  if (error) throw error;
});
beforeEach(async () => {
  await sql`TRUNCATE jobs`.execute(db);
});
afterAll(async () => {
  await db.destroy();
});

describe('PostgresJobsRepo', () => {
  it('creates and reads back a queued job', async () => {
    const job = newJob();
    await repo.create(job);
    expect(await repo.get(job.id)).toMatchObject({
      id: job.id,
      status: 'queued',
      attempts: 0,
      byte_size: 100,
      upload_key: job.uploadKey,
      result: null,
    });
    await expect(repo.ping()).resolves.toBeUndefined();
  });

  it('re-running migrations is a no-op', async () => {
    const { error, applied } = await migrateToLatest(db);
    expect(error).toBeUndefined();
    expect(applied).toEqual([]);
  });

  it('marks a succeeded job imported exactly once under concurrent calls', async () => {
    const job = newJob();
    await repo.create(job);
    expect(await repo.markImported(job.id)).toBe('not_ready');
    await sql`UPDATE jobs SET status = 'succeeded' WHERE id = ${job.id}`.execute(db);
    const results = await Promise.all([repo.markImported(job.id), repo.markImported(job.id)]);
    expect(results.sort()).toEqual(['already_imported', 'ok']);
    expect((await repo.get(job.id))?.imported_at).toBeInstanceOf(Date);
    expect(await repo.markImported(randomUUID())).toBe('not_found');
  });
});

describe('claimNextJob', () => {
  it('claims oldest first and skips rows another worker holds', async () => {
    const first = newJob();
    const second = newJob();
    await repo.create(first);
    await repo.create(second);

    await db.transaction().execute(async (trx) => {
      const a = await claimNextJob(trx, 60);
      // While the first claim's transaction is still open, a second worker must not block or double-claim.
      const b = await claimNextJob(db, 60);
      expect(a?.id).toBe(first.id);
      expect(b?.id).toBe(second.id);
    });
    expect(await claimNextJob(db, 60)).toBeUndefined();
    expect(await repo.get(first.id)).toMatchObject({ status: 'running', attempts: 1 });
  });

  it('reclaims a job whose lease expired, then fails it after the last attempt', async () => {
    const job = newJob();
    await repo.create(job);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const claimed = await claimNextJob(db, 60);
      expect(claimed).toMatchObject({ id: job.id, attempts: attempt });
      await sql`UPDATE jobs SET locked_until = now() - interval '1 second' WHERE id = ${job.id}`.execute(
        db,
      );
    }
    expect(await claimNextJob(db, 60)).toBeUndefined();
    expect(await repo.get(job.id)).toMatchObject({ status: 'failed', error: 'worker_failed' });
  });
});

describe('POST /jobs against Postgres', () => {
  it('stores the upload and the queued row', async () => {
    const dir = await tempStorageDir();
    await writeReadyManifest(dir);
    const app = await buildServer({
      config: { ...testConfig({}, dir), logLevel: 'silent' },
      repo,
      storage: new FsUploadStorage(dir),
      tracks: new FsTrackStorage(dir),
    });
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      ...multipart('a.wav', wavBytes()),
    });
    expect(res.statusCode).toBe(201);
    const { jobId } = res.json();
    expect(await repo.get(jobId)).toMatchObject({ status: 'queued', format: 'wav' });
    expect(await listUploads(dir)).toEqual([jobId]);
    expect((await app.inject({ method: 'GET', url: '/health' })).json()).toMatchObject({
      status: 'ok',
    });
    await app.close();
  });
});

describe('clearUploadKeys', () => {
  it('nulls only the given keys', async () => {
    const a = newJob();
    const b = newJob();
    await repo.create(a);
    await repo.create(b);
    await repo.clearUploadKeys([a.uploadKey]);
    expect((await repo.get(a.id))?.upload_key).toBeNull();
    expect((await repo.get(b.id))?.upload_key).toBe(b.uploadKey);
  });
});
