# Job Queue Contract

> **Source of truth:** `apps/api/src/jobs/repo.ts` (`claimNextJob`, tested against Postgres in `repo.int.test.ts`), `apps/api/src/migrations/`, `packages/shared/src/jobs.ts`.
> Worker side: `workers/convert/src/streusel_convert/queue.py` and `worker.py`, tested against the same migrated Postgres in `workers/convert/tests/test_worker.py`.

Conversion jobs live in the Postgres `jobs` table. The table is also the queue. There is no broker.

## Lifecycle

```
POST /jobs ──▶ queued ──claim──▶ running ──▶ succeeded
                  ▲                 │   └──▶ failed (error code)
                  └── lease expired ┘        (also failed: worker_failed after 3 attempts)
```

| Column | Written by | Meaning |
|---|---|---|
| `status` | API (`queued`), worker (the rest) | One of `JOB_STATUSES` |
| `stage` | Worker | `separating` → `transcribing` while running; null otherwise |
| `error` | Worker | One of `JOB_ERROR_CODES` when `failed` |
| `attempts` | Claim | Incremented on every claim |
| `locked_until` | Claim, worker heartbeat | Lease expiry |
| `upload_key` | API; worker sets it to null | `uploads/{jobId}` under `STORAGE_DIR`. Null means the file is gone |
| `result` | Worker | A `ConversionResult` (jsonb). Validated against the shared schema |
| `duration_sec` | Worker | Probed audio duration |
| `imported_at` | API | Set once when a succeeded result is saved to Imports; null otherwise |

There is no filename column, and there never will be.

The API conditionally sets `imported_at` only for a `succeeded` job whose value is still null. It is
not part of claiming, leases or worker completion, and the worker never reads it.

## Claiming (worker)

Run both statements, in order, in a loop with a short sleep when nothing is claimed:

```sql
-- 1. Fail jobs that used up their attempts.
UPDATE jobs SET status = 'failed', error = 'worker_failed', stage = NULL, finished_at = now()
WHERE status = 'running' AND locked_until < now() AND attempts >= 3;

-- 2. Claim the oldest claimable job. SKIP LOCKED lets several workers run safely.
UPDATE jobs
SET status = 'running', attempts = attempts + 1,
    locked_until = now() + make_interval(secs => :lease_seconds),
    started_at = coalesce(started_at, now())
WHERE id = (
  SELECT id FROM jobs
  WHERE status = 'queued' OR (status = 'running' AND locked_until < now())
  ORDER BY created_at
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
RETURNING *;
```

## While running

- **Heartbeat:** `UPDATE jobs SET locked_until = now() + make_interval(secs => :lease_seconds) WHERE id = :id AND status = 'running'` well before the lease ends. A worker that stops heartbeating loses the job to the next claim.
- **Stage:** set `stage` when each stage starts.
- **Finish:** set `status`, `stage = NULL`, `finished_at = now()`, plus `result` or `error`.
- **Errors:** a pipeline exception fails the job right away with `worker_failed`. It isn't retried, because the upload is deleted in `finally`. Retries happen only when a worker dies mid-job (its lease expires) and the upload is still there. Unreadable audio fails with `unsupported_format`, and audio over `MAX_AUDIO_SECONDS` with `too_long` (its probed duration is recorded).
- **Contract:** before `complete`, the result is validated against `packages/shared/schema/conversion-result.schema.json`, which is generated from the TS types (`pnpm --filter @streusel/shared schema`, checked for drift in CI). `contract.py` also checks what JSON Schema can't express, as the shared zod refinements do: pitched notes end after they start, and `sections` (#66, optional) each end after they start, in order, without overlapping. A result that fails validation fails the job with `worker_failed`.

## Upload deletion (worker)

The upload must be deleted whatever happens to the job (architecture.md § No audio retention):

1. In `finally`: delete `STORAGE_DIR/{upload_key}` and set `upload_key = NULL`.
2. Sweep: delete any file under `STORAGE_DIR/uploads/` older than 1 hour, and set `upload_key = NULL` on its row.

The API writes each upload as `{key}.part` and renames it when complete. A worker never sees a partial file under the final key. The sweep also removes stale `.part` files.
