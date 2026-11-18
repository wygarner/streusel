"""Worker side of docs/system-docs/engineering/job-queue.md. Mirrors claimNextJob in the API."""

from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

MAX_ATTEMPTS = 3

Job = dict[str, Any]


def connect(database_url: str) -> psycopg.Connection:
    return psycopg.connect(database_url, autocommit=True, row_factory=dict_row)


def claim(conn: psycopg.Connection, lease_seconds: int) -> Job | None:
    conn.execute(
        """
        UPDATE jobs
        SET status = 'failed', error = 'worker_failed', stage = NULL, finished_at = now()
        WHERE status = 'running' AND locked_until < now() AND attempts >= %s
        """,
        (MAX_ATTEMPTS,),
    )
    return conn.execute(
        """
        UPDATE jobs
        SET status = 'running',
            attempts = attempts + 1,
            locked_until = now() + make_interval(secs => %s),
            started_at = coalesce(started_at, now())
        WHERE id = (
          SELECT id FROM jobs
          WHERE status = 'queued' OR (status = 'running' AND locked_until < now())
          ORDER BY created_at
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        )
        RETURNING *
        """,
        (lease_seconds,),
    ).fetchone()


def heartbeat(conn: psycopg.Connection, job_id: str, lease_seconds: int) -> None:
    conn.execute(
        "UPDATE jobs SET locked_until = now() + make_interval(secs => %s)"
        " WHERE id = %s AND status = 'running'",
        (lease_seconds, job_id),
    )


def set_stage(conn: psycopg.Connection, job_id: str, stage: str) -> None:
    conn.execute("UPDATE jobs SET stage = %s WHERE id = %s", (stage, job_id))


def complete(conn: psycopg.Connection, job_id: str, duration_sec: float, result: dict) -> None:
    conn.execute(
        """
        UPDATE jobs SET status = 'succeeded', stage = NULL, error = NULL, finished_at = now(),
                        duration_sec = %s, result = %s
        WHERE id = %s
        """,
        (duration_sec, Jsonb(result), job_id),
    )


def fail(conn: psycopg.Connection, job_id: str, code: str, duration_sec: float | None) -> None:
    conn.execute(
        """
        UPDATE jobs SET status = 'failed', stage = NULL, error = %s, finished_at = now(),
                        duration_sec = coalesce(%s, duration_sec)
        WHERE id = %s
        """,
        (code, duration_sec, job_id),
    )


def clear_upload_keys(conn: psycopg.Connection, keys: list[str]) -> None:
    if keys:
        conn.execute("UPDATE jobs SET upload_key = NULL WHERE upload_key = ANY(%s)", (keys,))
