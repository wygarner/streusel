import type { ConversionResult, JobErrorCode, JobStage, JobStatus } from '@streusel/shared';
import { Kysely, PostgresDialect, type Generated, type Selectable } from 'kysely';
import pg from 'pg';

export interface JobsTable {
  id: string;
  status: JobStatus;
  stage: JobStage | null;
  error: JobErrorCode | null;
  attempts: Generated<number>;
  locked_until: Date | null;
  created_at: Generated<Date>;
  started_at: Date | null;
  finished_at: Date | null;
  byte_size: number;
  format: string;
  duration_sec: number | null;
  /** Relative storage key of the upload. Set to null once the worker or sweep deletes the file. */
  upload_key: string | null;
  result: ConversionResult | null;
  /** Set once the browser has persisted the succeeded result as an import track. */
  imported_at: Date | null;
}

export interface Database {
  jobs: JobsTable;
}

export type JobRow = Selectable<JobsTable>;

export function createDb(databaseUrl: string): Kysely<Database> {
  return new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: databaseUrl, max: 10 }) }),
  });
}
