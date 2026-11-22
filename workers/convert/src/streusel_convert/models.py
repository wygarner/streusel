from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from importlib import resources
from pathlib import Path
from typing import TextIO

from streusel_convert.terms import NOTICE


@dataclass(frozen=True)
class ModelFile:
    path: str
    url: str
    sha256: str
    bytes: int


@dataclass(frozen=True)
class RequiredModel:
    name: str
    files: tuple[ModelFile, ...]


def load_required(path: Path) -> RequiredModel:
    data = json.loads(path.read_text())
    return RequiredModel(
        name=data["name"],
        files=tuple(ModelFile(**item) for item in data["files"]),
    )


def _manifest(required: RequiredModel) -> dict:
    return {
        "name": required.name,
        "files": [{"path": item.path, "sha256": item.sha256} for item in required.files],
    }


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def readiness(models_dir: Path, required: RequiredModel, *, verify_hashes: bool = True) -> str:
    manifest_path = models_dir / "manifest.json"
    if not manifest_path.is_file():
        return "missing"
    try:
        manifest = json.loads(manifest_path.read_text())
    except (OSError, json.JSONDecodeError):
        return "invalid"
    if manifest != _manifest(required):
        return "outdated"
    for item in required.files:
        checkpoint = models_dir / "demucs" / item.path
        try:
            if checkpoint.stat().st_size != item.bytes:
                return "invalid"
            if verify_hashes and _sha256(checkpoint) != item.sha256:
                return "invalid"
        except OSError:
            return "missing"
    return "ready"


class ModelReadiness:
    """Hashes once per process start and again when the manifest changes."""

    def __init__(self, models_dir: Path, required: RequiredModel):
        self.models_dir = models_dir
        self.required = required
        self._signature: tuple[int, int] | None = None
        self._state: str | None = None

    def state(self) -> str:
        manifest = self.models_dir / "manifest.json"
        try:
            info = manifest.stat()
            signature = (info.st_mtime_ns, info.st_size)
        except OSError:
            signature = None
        if self._state is None or signature != self._signature:
            self._state = readiness(self.models_dir, self.required, verify_hashes=True)
            self._signature = signature
        return self._state


class FetchFailure(Exception):
    def __init__(self, code: int, reason: str, status: int | None = None):
        super().__init__(reason)
        self.code = code
        self.reason = reason
        self.status = status


def _download(item: ModelFile, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    written = 0
    try:
        with (
            urllib.request.urlopen(item.url, timeout=60) as response,
            destination.open("wb") as out,
        ):
            while chunk := response.read(1024 * 1024):
                written += len(chunk)
                if written > item.bytes:
                    raise FetchFailure(3, "too_large")
                out.write(chunk)
    except urllib.error.HTTPError as error:
        raise FetchFailure(3, "http", error.code) from error
    except TimeoutError as error:
        raise FetchFailure(3, "timeout") from error
    except (OSError, urllib.error.URLError) as error:
        raise FetchFailure(3, "network") from error


def _copy_model_yaml(required: RequiredModel, checkpoint_dir: Path) -> None:
    source = resources.files("demucs").joinpath("remote", f"{required.name}.yaml")
    checkpoint_dir.mkdir(parents=True, exist_ok=True)
    with resources.as_file(source) as source_path:
        shutil.copyfile(source_path, checkpoint_dir / f"{required.name}.yaml")


def fetch_models(
    models_dir: Path,
    required: RequiredModel,
    *,
    accept_terms: bool,
    input_stream: TextIO = sys.stdin,
    output: TextIO = sys.stdout,
) -> int:
    if readiness(models_dir, required) == "ready":
        print(f"{required.name} is already set up.", file=output)
        return 0

    print(NOTICE, file=output)
    total_mb = sum(item.bytes for item in required.files) / 1_000_000
    print(f"Download {total_mb:.1f} MB from Meta? Type yes to continue: ", end="", file=output)
    if not accept_terms:
        if not input_stream.isatty() or input_stream.readline().strip().lower() != "yes":
            print("Nothing downloaded.", file=output)
            return 2
    else:
        print("accepted by --accept-terms", file=output)

    models_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = models_dir / "manifest.json"
    manifest_path.unlink(missing_ok=True)
    try:
        for item in required.files:
            destination = models_dir / "demucs" / item.path
            partial = destination.with_suffix(destination.suffix + ".part")
            partial.unlink(missing_ok=True)
            _download(item, partial)
            if partial.stat().st_size != item.bytes or _sha256(partial) != item.sha256:
                partial.unlink(missing_ok=True)
                raise FetchFailure(4, "verification")
            os.replace(partial, destination)
            _copy_model_yaml(required, destination.parent)

        required_paths = {models_dir / "demucs" / item.path for item in required.files} | {
            (models_dir / "demucs" / item.path).parent / f"{required.name}.yaml"
            for item in required.files
        }
        demucs_dir = models_dir / "demucs"
        if demucs_dir.exists():
            for path in demucs_dir.rglob("*"):
                if (
                    path.is_file()
                    and path not in required_paths
                    and not path.name.endswith(".part")
                ):
                    path.unlink()

        partial_manifest = manifest_path.with_suffix(".json.part")
        partial_manifest.write_text(json.dumps(_manifest(required), indent=2) + "\n")
        os.replace(partial_manifest, manifest_path)
    except FetchFailure:
        raise
    except OSError as error:
        raise FetchFailure(3, "network") from error

    print(f"{required.name} is ready.", file=output)
    return 0
