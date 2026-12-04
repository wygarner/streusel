import os
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path


def _repo_schema_path() -> Path:
    """packages/shared/schema/ relative to this file in a repo checkout.

    The image sets CONVERSION_RESULT_SCHEMA instead.
    """
    return (
        Path(__file__).resolve().parents[4] / "packages/shared/schema/conversion-result.schema.json"
    )


def _repo_model_schema_path() -> Path:
    return Path(__file__).resolve().parents[4] / "packages/shared/schema/separation-model.json"


@dataclass(frozen=True)
class WorkerConfig:
    database_url: str
    storage_dir: Path
    max_audio_seconds: int
    worker_device: str
    release: str
    env: str
    log_level: str
    schema_path: Path
    model_schema_path: Path
    models_dir: Path
    lease_seconds: int = 120
    poll_seconds: float = 2.0
    sweep_seconds: int = 300
    upload_max_age_seconds: int = 3600

    @classmethod
    def from_env(cls, env: Mapping[str, str] = os.environ) -> "WorkerConfig":
        device = env.get("WORKER_DEVICE", "auto")
        if device not in ("auto", "cuda", "cpu"):
            raise ValueError("WORKER_DEVICE must be auto, cuda or cpu")
        return cls(
            database_url=env.get(
                "DATABASE_URL", "postgres://streusel:streusel@localhost:54320/streusel"
            ),
            storage_dir=Path(env.get("STORAGE_DIR", "./data")),
            max_audio_seconds=int(env.get("MAX_AUDIO_SECONDS", "600")),
            worker_device=device,
            release=env.get("RELEASE", "dev"),
            env=env.get("NODE_ENV", env.get("APP_ENV", "development")),
            log_level=env.get("LOG_LEVEL", "info"),
            schema_path=Path(env["CONVERSION_RESULT_SCHEMA"])
            if "CONVERSION_RESULT_SCHEMA" in env
            else _repo_schema_path(),
            model_schema_path=Path(env["SEPARATION_MODEL_SCHEMA"])
            if "SEPARATION_MODEL_SCHEMA" in env
            else _repo_model_schema_path(),
            models_dir=Path(env.get("MODELS_DIR", "./models")),
            lease_seconds=int(env.get("LEASE_SECONDS", "120")),
            poll_seconds=float(env.get("POLL_SECONDS", "2")),
        )
