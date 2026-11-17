import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_jobs.js';

/** Every migration, in order. A static map so the compiled build needs no directory scanning. */
export const migrations: Record<string, Migration> = {
  '0001_jobs': m0001,
};
