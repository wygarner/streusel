import re
import time
from pathlib import Path

_KEY = re.compile(r"^uploads/[0-9a-f-]{36}$")


def upload_path(storage_dir: Path, key: str) -> Path:
    if not _KEY.match(key):
        raise ValueError("Invalid storage key")
    return storage_dir / key


def delete_upload(storage_dir: Path, key: str) -> None:
    upload_path(storage_dir, key).unlink(missing_ok=True)


def sweep(storage_dir: Path, max_age_seconds: float, now: float | None = None) -> list[str]:
    """Deletes uploads and stale `.part` files older than max_age_seconds.

    The worker's half of the two independent sweeps (architecture.md § No audio retention).
    Returns the keys of removed uploads (not `.part` files) so their rows can be cleared.
    """
    now = time.time() if now is None else now
    directory = storage_dir / "uploads"
    if not directory.is_dir():
        return []
    removed: list[str] = []
    for entry in directory.iterdir():
        try:
            if now - entry.stat().st_mtime < max_age_seconds:
                continue
            entry.unlink(missing_ok=True)
        except FileNotFoundError:
            continue
        if not entry.name.endswith(".part"):
            removed.append(f"uploads/{entry.name}")
    return removed
