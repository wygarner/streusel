import { mkdir, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listUploads, MemoryJobsRepo, tempStorageDir } from '../test-helpers.js';
import { sweepUploads, UPLOAD_MAX_AGE_MS } from './sweep.js';

const OLD = '11111111-1111-4111-8111-111111111111';
const NEW = '22222222-2222-4222-8222-222222222222';
const STALE_PART = '33333333-3333-4333-8333-333333333333.part';

describe('sweepUploads', () => {
  it('removes files older than an hour, including stale .part files, and clears their keys', async () => {
    const dir = await tempStorageDir();
    await mkdir(join(dir, 'uploads'));
    const repo = new MemoryJobsRepo();
    for (const id of [OLD, NEW])
      await repo.create({ id, byteSize: 1, format: 'wav', uploadKey: `uploads/${id}` });
    const old = new Date(Date.now() - UPLOAD_MAX_AGE_MS - 1000);
    for (const name of [OLD, NEW, STALE_PART]) await writeFile(join(dir, 'uploads', name), 'x');
    for (const name of [OLD, STALE_PART]) await utimes(join(dir, 'uploads', name), old, old);

    expect(await sweepUploads(dir, repo)).toBe(2);
    expect(await listUploads(dir)).toEqual([NEW]);
    expect(repo.rows.get(OLD)?.upload_key).toBeNull();
    expect(repo.rows.get(NEW)?.upload_key).toBe(`uploads/${NEW}`);
  });

  it('does nothing when the uploads directory does not exist yet', async () => {
    expect(await sweepUploads(await tempStorageDir(), new MemoryJobsRepo())).toBe(0);
  });
});
