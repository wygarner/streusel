import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { JobsRepo } from './repo.js';

export const UPLOAD_MAX_AGE_MS = 60 * 60 * 1000;

/**
 * Deletes uploads (and stale `.part` files) older than `maxAgeMs`. This is one of two independent
 * sweeps, the worker runs the other: a backstop for the no-retention promise if a worker crashes.
 * Returns the number of files removed. Logs nothing about the files except the count.
 */
export async function sweepUploads(
  storageDir: string,
  repo: Pick<JobsRepo, 'clearUploadKeys'>,
  maxAgeMs = UPLOAD_MAX_AGE_MS,
  now = Date.now(),
): Promise<number> {
  const dir = join(storageDir, 'uploads');
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw err;
  }
  let removed = 0;
  const removedKeys: string[] = [];
  for (const name of names) {
    const path = join(dir, name);
    const info = await stat(path).catch(() => null);
    if (!info || now - info.mtimeMs < maxAgeMs) continue;
    await rm(path, { force: true });
    removed++;
    if (!name.endsWith('.part')) removedKeys.push(`uploads/${name}`);
  }
  if (removedKeys.length) await repo.clearUploadKeys(removedKeys);
  return removed;
}
