import { sql, type Kysely } from 'kysely';
import type { Database, JobRow } from '../db.js';

export interface NewJob {
  id: string;
  byteSize: number;
  format: string;
  uploadKey: string;
}

export interface JobsRepo {
  create(job: NewJob): Promise<void>;
  get(id: string): Promise<JobRow | undefined>;
  markImported(id: string): Promise<'ok' | 'not_found' | 'not_ready' | 'already_imported'>;
  /** Marks uploads as deleted (sweep). */
  clearUploadKeys(keys: string[]): Promise<void>;
  /** Throws if the database is unreachable. */
  ping(): Promise<void>;
}

export class PostgresJobsRepo implements JobsRepo {
  constructor(private readonly db: Kysely<Database>) {}

  async create(job: NewJob): Promise<void> {
    await this.db
      .insertInto('jobs')
      .values({
        id: job.id,
        status: 'queued',
        stage: null,
        error: null,
        locked_until: null,
        started_at: null,
        finished_at: null,
        byte_size: job.byteSize,
        format: job.format,
        duration_sec: null,
        upload_key: job.uploadKey,
        result: null,
        imported_at: null,
      })
      .execute();
  }

  async get(id: string): Promise<JobRow | undefined> {
    return this.db.selectFrom('jobs').selectAll().where('id', '=', id).executeTakeFirst();
  }

  async markImported(id: string): Promise<'ok' | 'not_found' | 'not_ready' | 'already_imported'> {
    const updated = await this.db
      .updateTable('jobs')
      .set({ imported_at: new Date() })
      .where('id', '=', id)
      .where('status', '=', 'succeeded')
      .where('imported_at', 'is', null)
      .returning('id')
      .executeTakeFirst();
    if (updated) return 'ok';

    const row = await this.db
      .selectFrom('jobs')
      .select(['status', 'imported_at'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) return 'not_found';
    if (row.status !== 'succeeded') return 'not_ready';
    return 'already_imported';
  }

  async clearUploadKeys(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await this.db
      .updateTable('jobs')
      .set({ upload_key: null })
      .where('upload_key', 'in', keys)
      .execute();
  }

  async ping(): Promise<void> {
    await sql`SELECT 1`.execute(this.db);
  }
}

export const MAX_ATTEMPTS = 3;

/**
 * The queue contract the Python worker implements (docs/system-docs/engineering/job-queue.md).
 * Kept here so the contract is tested against real Postgres.
 *
 * 1. Jobs whose lease expired after MAX_ATTEMPTS fail with `worker_failed`.
 * 2. Claim the oldest queued job, or a running job whose lease expired, skipping rows other
 *    workers hold locks on.
 */
export async function claimNextJob(
  db: Kysely<Database>,
  leaseSeconds: number,
): Promise<JobRow | undefined> {
  await sql`
    UPDATE jobs SET status = 'failed', error = 'worker_failed', stage = NULL, finished_at = now()
    WHERE status = 'running' AND locked_until < now() AND attempts >= ${MAX_ATTEMPTS}
  `.execute(db);

  const { rows } = await sql<JobRow>`
    UPDATE jobs
    SET status = 'running',
        attempts = attempts + 1,
        locked_until = now() + make_interval(secs => ${leaseSeconds}),
        started_at = coalesce(started_at, now())
    WHERE id = (
      SELECT id FROM jobs
      WHERE status = 'queued' OR (status = 'running' AND locked_until < now())
      ORDER BY created_at
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING *
  `.execute(db);
  return rows[0];
}
