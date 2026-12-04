from collections.abc import Callable
from pathlib import Path
from typing import Protocol


class ConversionError(Exception):
    """A failure the user can be told about. `code` is one of the shared JOB_ERROR_CODES."""

    code = "worker_failed"

    def __init__(self, duration_sec: float | None = None):
        super().__init__(self.code)
        self.duration_sec = duration_sec


class TooLong(ConversionError):
    code = "too_long"


class Converter(Protocol):
    def __call__(
        self,
        path: Path,
        *,
        max_seconds: int,
        device: str,
        models_dir: Path,
        on_stage: Callable[[str], None],
        on_event: Callable[[str], None] | None = None,
    ) -> tuple[float, dict]:
        """Returns (duration_sec, ConversionResult). Raises ConversionError.

        `on_event` receives named, content-free events worth a log line (e.g. "structure_fallback").
        """
        ...
