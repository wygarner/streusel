import os
import uuid
from pathlib import Path

import pytest
import structlog

from streusel_convert import queue
from streusel_convert.config import WorkerConfig


@pytest.fixture
def cfg(tmp_path: Path) -> WorkerConfig:
    base = WorkerConfig.from_env(dict(os.environ))
    return WorkerConfig(
        **{
            **base.__dict__,
            "storage_dir": tmp_path,
            "lease_seconds": 60,
            "poll_seconds": 0.05,
            "release": "test",
        }
    )


@pytest.fixture
def log():
    return structlog.get_logger().bind(service="worker-test")


@pytest.fixture
def conn(cfg: WorkerConfig):
    """A connection to a Postgres migrated by the API (`pnpm --filter @streusel/api migrate`)."""
    try:
        c = queue.connect(cfg.database_url)
    except Exception as e:  # noqa: BLE001
        if os.environ.get("CI"):
            raise
        pytest.skip(f"Postgres unavailable ({type(e).__name__}); start deploy/compose.dev.yml")
    exists = c.execute("SELECT to_regclass('public.jobs') AS t").fetchone()["t"]
    if not exists:
        if os.environ.get("CI"):
            raise RuntimeError("jobs table missing: run the API migrations first")
        pytest.skip("jobs table missing: run `pnpm --filter @streusel/api migrate`")
    c.execute("TRUNCATE jobs")
    yield c
    c.close()


def insert_job(conn, storage_dir: Path, content: bytes | None = b"RIFF0000WAVE") -> str:
    """Inserts a queued job the way the API does, writing its upload unless content is None."""
    job_id = str(uuid.uuid4())
    key = f"uploads/{job_id}"
    if content is not None:
        (storage_dir / "uploads").mkdir(exist_ok=True)
        (storage_dir / key).write_bytes(content)
    conn.execute(
        "INSERT INTO jobs (id, status, byte_size, format, upload_key)"
        " VALUES (%s, 'queued', %s, 'wav', %s)",
        (job_id, len(content or b""), key),
    )
    return job_id
