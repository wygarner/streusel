import logging

import structlog

SERVICE = "worker"


def configure_logging(level: str, release: str, env: str) -> structlog.stdlib.BoundLogger:
    """JSON lines to stdout with the same base fields as the API (bootstrap guide §6.1).

    Bind job IDs, stages, durations and counts only. Never file paths outside STORAGE_DIR,
    file names, audio, or note data.
    """
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", key="time"),
            structlog.processors.dict_tracebacks,
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(
            logging.getLevelNamesMapping()[level.upper()]
        ),
        cache_logger_on_first_use=False,
    )
    return structlog.get_logger().bind(service=SERVICE, env=env, release=release)
