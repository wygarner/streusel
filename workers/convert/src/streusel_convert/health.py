import os

SERVICE = "worker"


def health() -> dict[str, str]:
    """Same shape as the shared HealthResponse contract (packages/shared/src/api.ts)."""
    return {"status": "ok", "service": SERVICE, "release": os.environ.get("RELEASE", "dev")}
