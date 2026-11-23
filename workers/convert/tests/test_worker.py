import threading
import time

import pytest

from streusel_convert import queue
from streusel_convert.pipeline import ConversionError, TooLong
from streusel_convert.worker import process_job, run

from .conftest import insert_job

pytestmark = pytest.mark.db

RESULT = {
    "durationSec": 8.0,
    "tempoBpm": 120.0,
    "notes": [
        {
            "kind": "pitched",
            "stem": "bass",
            "startSec": 0,
            "endSec": 0.5,
            "midi": 36,
            "velocity": 0.8,
        }
    ],
}


def fake_convert(result=RESULT, raises=None, sleep=0.0, stages=("separating", "transcribing")):
    seen = []

    def convert(path, *, max_seconds, device, models_dir, on_stage, on_event=None):
        seen.append(path.read_bytes())
        for s in stages:
            on_stage(s)
        time.sleep(sleep)
        if raises:
            raise raises
        return 8.0, result

    convert.seen = seen
    return convert


def job_row(conn, job_id):
    return conn.execute("SELECT * FROM jobs WHERE id = %s", (job_id,)).fetchone()


def claim_and_process(conn, cfg, log, convert):
    job = queue.claim(conn, cfg.lease_seconds)
    process_job(conn, cfg, job, convert, log)
    return str(job["id"])


def assert_upload_gone(conn, cfg, job_id):
    assert not (cfg.storage_dir / "uploads" / job_id).exists()
    assert job_row(conn, job_id)["upload_key"] is None


def test_success_stores_result_and_deletes_upload(conn, cfg, log):
    job_id = insert_job(conn, cfg.storage_dir)
    convert = fake_convert()
    claim_and_process(conn, cfg, log, convert)

    row = job_row(conn, job_id)
    assert row["status"] == "succeeded"
    assert row["stage"] is None
    assert row["result"] == RESULT
    assert row["duration_sec"] == 8.0
    assert convert.seen == [b"RIFF0000WAVE"]
    assert_upload_gone(conn, cfg, job_id)


def test_structure_fallback_is_logged_with_safe_fields_only(conn, cfg, log):
    from structlog.testing import capture_logs

    job_id = insert_job(conn, cfg.storage_dir)

    def convert(path, *, max_seconds, device, models_dir, on_stage, on_event=None):
        on_stage("separating")
        on_stage("transcribing")
        on_event("structure_fallback")
        return 8.0, RESULT

    with capture_logs() as logs:
        claim_and_process(conn, cfg, log, convert)
    assert job_row(conn, job_id)["status"] == "succeeded"
    [line] = [entry for entry in logs if entry["event"] == "structure_fallback"]
    # The event name, the stage and the job's bound fields: nothing about the audio or its sections.
    assert set(line) <= {"event", "stage", "job_id", "attempt", "service", "log_level"}
    assert line["stage"] == "transcribing"
    assert line["job_id"] == job_id


@pytest.mark.parametrize(
    ("error", "code"),
    [
        (TooLong(700.0), "too_long"),
        (ConversionError(), "worker_failed"),
        (RuntimeError("boom"), "worker_failed"),
    ],
)
def test_failures_record_the_code_and_still_delete_the_upload(conn, cfg, log, error, code):
    job_id = insert_job(conn, cfg.storage_dir)
    claim_and_process(conn, cfg, log, fake_convert(raises=error))
    row = job_row(conn, job_id)
    assert (row["status"], row["error"], row["stage"]) == ("failed", code, None)
    assert_upload_gone(conn, cfg, job_id)


def test_too_long_records_the_duration(conn, cfg, log):
    job_id = insert_job(conn, cfg.storage_dir)
    claim_and_process(conn, cfg, log, fake_convert(raises=TooLong(700.0)))
    assert job_row(conn, job_id)["duration_sec"] == 700.0


def test_result_that_violates_the_contract_fails_the_job(conn, cfg, log):
    job_id = insert_job(conn, cfg.storage_dir)
    bad = {
        **RESULT,
        "notes": [{"kind": "drum", "stem": "drums", "startSec": 0, "hit": "x", "velocity": 1}],
    }
    claim_and_process(conn, cfg, log, fake_convert(result=bad))
    assert job_row(conn, job_id)["error"] == "worker_failed"
    assert_upload_gone(conn, cfg, job_id)


def test_missing_upload_fails_the_job(conn, cfg, log):
    job_id = insert_job(conn, cfg.storage_dir, content=None)
    claim_and_process(conn, cfg, log, fake_convert())
    row = job_row(conn, job_id)
    assert (row["status"], row["error"]) == ("failed", "worker_failed")
    assert row["upload_key"] is None


def test_heartbeat_extends_the_lease(conn, cfg, log):
    cfg = cfg.__class__(**{**cfg.__dict__, "lease_seconds": 1})
    job_id = insert_job(conn, cfg.storage_dir)
    leases = []

    def convert(path, *, max_seconds, device, models_dir, on_stage, on_event=None):
        for _ in range(3):
            time.sleep(0.6)
            leases.append(job_row(conn, job_id)["locked_until"])
        return 8.0, RESULT

    claim_and_process(conn, cfg, log, convert)
    assert leases[-1] > leases[0], "lease was not extended while the job ran"
    assert job_row(conn, job_id)["status"] == "succeeded"


def test_run_loop_processes_queued_jobs_and_sweeps(conn, cfg, log, monkeypatch):
    import os

    # Simulate a host booted seconds ago: the startup sweep must still run.
    monkeypatch.setattr("streusel_convert.worker.time.monotonic", lambda: 5.0)

    stale = "33333333-3333-4333-8333-333333333333"
    (cfg.storage_dir / "uploads").mkdir()
    (cfg.storage_dir / "uploads" / stale).write_bytes(b"x")
    os.utime(cfg.storage_dir / "uploads" / stale, (time.time() - 7200,) * 2)
    job_ids = [insert_job(conn, cfg.storage_dir) for _ in range(2)]

    stop = threading.Event()

    class Ready:
        required = type("Required", (), {"name": "htdemucs"})()

        def state(self):
            return "ready"

    thread = threading.Thread(target=run, args=(cfg, fake_convert(), log, stop, Ready()))
    thread.start()
    deadline = time.time() + 10
    while time.time() < deadline:
        if all(job_row(conn, j)["status"] == "succeeded" for j in job_ids):
            break
        time.sleep(0.05)
    stop.set()
    thread.join(timeout=5)

    assert [job_row(conn, j)["status"] for j in job_ids] == ["succeeded", "succeeded"]
    assert list((cfg.storage_dir / "uploads").iterdir()) == []


def test_run_loop_does_not_claim_without_models(conn, cfg, log):
    job_id = insert_job(conn, cfg.storage_dir)

    class Missing:
        required = type("Required", (), {"name": "htdemucs"})()

        def state(self):
            return "missing"

    stop = threading.Event()
    thread = threading.Thread(target=run, args=(cfg, fake_convert(), log, stop, Missing()))
    thread.start()
    time.sleep(0.15)
    stop.set()
    thread.join(timeout=5)

    assert job_row(conn, job_id)["status"] == "queued"
