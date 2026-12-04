import threading
import time
from pathlib import Path

import psycopg

from streusel_convert import queue
from streusel_convert.config import WorkerConfig
from streusel_convert.contract import InvalidResult, validate_result
from streusel_convert.models import ModelReadiness, load_required
from streusel_convert.pipeline import ConversionError, Converter
from streusel_convert.storage import delete_upload, sweep, upload_path


class Heartbeat:
    """Extends the job's lease from a separate connection while the pipeline runs."""

    def __init__(self, database_url: str, job_id: str, lease_seconds: int):
        self._url, self._job_id, self._lease = database_url, job_id, lease_seconds
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, daemon=True)

    def __enter__(self):
        self._thread.start()
        return self

    def __exit__(self, *exc):
        self._stop.set()
        self._thread.join(timeout=5)

    def _run(self):
        with queue.connect(self._url) as conn:
            while not self._stop.wait(self._lease / 3):
                queue.heartbeat(conn, self._job_id, self._lease)


def count_by_stem(result: dict) -> dict[str, int]:
    counts: dict[str, int] = {}
    for note in result["notes"]:
        counts[note["stem"]] = counts.get(note["stem"], 0) + 1
    return counts


def process_job(
    conn: psycopg.Connection, cfg: WorkerConfig, job: queue.Job, convert: Converter, log
) -> None:
    job_id = str(job["id"])
    key: str | None = job["upload_key"]
    log = log.bind(job_id=job_id, attempt=job["attempts"])
    started = time.monotonic()
    log.info("Job started", byte_size=job["byte_size"], format=job["format"])
    try:
        with Heartbeat(cfg.database_url, job_id, cfg.lease_seconds):
            path: Path | None = upload_path(cfg.storage_dir, key) if key else None
            if path is None or not path.is_file():
                queue.fail(conn, job_id, "worker_failed", None)
                log.warning("Job failed: upload missing", error="worker_failed")
                return

            def on_stage(stage: str) -> None:
                queue.set_stage(conn, job_id, stage)
                log.info("Stage started", stage=stage)

            def on_event(name: str) -> None:
                # The event's name only: never counts, sections, chords or anything about the audio.
                log.info(name, stage="transcribing")

            try:
                duration, result = convert(
                    path,
                    max_seconds=cfg.max_audio_seconds,
                    device=cfg.worker_device,
                    models_dir=cfg.models_dir,
                    on_stage=on_stage,
                    on_event=on_event,
                )
                validate_result(result, cfg.schema_path)
            except ConversionError as e:
                queue.fail(conn, job_id, e.code, e.duration_sec)
                log.info("Job failed", error=e.code, duration_sec=e.duration_sec)
                return
            except InvalidResult as e:
                queue.fail(conn, job_id, "worker_failed", None)
                log.error(
                    "Job failed: result violates contract", error="worker_failed", reason=str(e)
                )
                return
            except Exception as e:  # noqa: BLE001 - any pipeline crash fails the job, not the worker
                queue.fail(conn, job_id, "worker_failed", None)
                log.error(
                    "Job failed: pipeline error", error="worker_failed", err_type=type(e).__name__
                )
                return

            queue.complete(conn, job_id, duration, result)
            log.info(
                "Job succeeded",
                duration_sec=round(duration, 2),
                elapsed_sec=round(time.monotonic() - started, 2),
                notes_by_stem=count_by_stem(result),
                tempo_bpm=result["tempoBpm"],
            )
    finally:
        # The no-retention promise: the upload goes whatever happened above.
        if key:
            try:
                delete_upload(cfg.storage_dir, key)
                queue.clear_upload_keys(conn, [key])
            except Exception as e:  # noqa: BLE001 - the sweep is the backstop
                log.error("Upload delete failed; sweep will retry", err_type=type(e).__name__)


def run_sweep(conn: psycopg.Connection, cfg: WorkerConfig, log) -> None:
    removed = sweep(cfg.storage_dir, cfg.upload_max_age_seconds)
    if removed:
        queue.clear_upload_keys(conn, removed)
        log.info("Upload sweep removed stale files", removed=len(removed))


def run(
    cfg: WorkerConfig,
    convert: Converter,
    log,
    stop: threading.Event,
    model_readiness: ModelReadiness | None = None,
) -> None:
    """Claim and process jobs until `stop` is set. Finishes the current job before returning."""
    log.info("Worker started", device=cfg.worker_device)
    # None, not 0.0: monotonic() counts from boot, so 0.0 would skip the startup sweep on a
    # freshly booted host.
    last_sweep: float | None = None
    model_readiness = model_readiness or ModelReadiness(
        cfg.models_dir, load_required(cfg.model_schema_path)
    )
    last_model_state: str | None = None
    with queue.connect(cfg.database_url) as conn:
        while not stop.is_set():
            if last_sweep is None or time.monotonic() - last_sweep >= cfg.sweep_seconds:
                run_sweep(conn, cfg, log)
                last_sweep = time.monotonic()
            model_state = model_readiness.state()
            if model_state != last_model_state:
                if model_state == "ready":
                    log.info("models_ready", model=model_readiness.required.name)
                else:
                    log.info("models_not_ready", state=model_state)
                last_model_state = model_state
            if model_state != "ready":
                stop.wait(cfg.poll_seconds)
                continue
            job = queue.claim(conn, cfg.lease_seconds)
            if job is None:
                stop.wait(cfg.poll_seconds)
                continue
            process_job(conn, cfg, job, convert, log)
    log.info("Worker stopped")
