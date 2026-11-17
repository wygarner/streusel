import { sql, type Kysely } from 'kysely';

// Frozen once released: never edit, add a new migration instead.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE jobs (
      id            uuid PRIMARY KEY,
      status        text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'expired')),
      stage         text CHECK (stage IN ('separating', 'transcribing')),
      error         text CHECK (error IN ('conversion_disabled', 'unsupported_format', 'too_large', 'too_long', 'worker_failed', 'timeout')),
      attempts      integer NOT NULL DEFAULT 0,
      locked_until  timestamptz,
      created_at    timestamptz NOT NULL DEFAULT now(),
      started_at    timestamptz,
      finished_at   timestamptz,
      byte_size     integer NOT NULL CHECK (byte_size >= 0),
      format        text NOT NULL,
      duration_sec  double precision,
      upload_key    text,
      result        jsonb
    )
  `.execute(db);
  // The worker's claim query scans claimable jobs oldest first.
  await sql`CREATE INDEX jobs_claimable_idx ON jobs (created_at) WHERE status IN ('queued', 'running')`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE jobs`.execute(db);
}
