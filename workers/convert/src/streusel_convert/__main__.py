import json
import signal
import sys
import threading
from pathlib import Path

from streusel_convert.health import health


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if args == ["health"]:
        print(json.dumps(health()))
        return 0
    if args and args[0] == "fetch-models" and args[1:] in ([], ["--accept-terms"]):
        from streusel_convert.config import WorkerConfig
        from streusel_convert.log import configure_logging
        from streusel_convert.models import FetchFailure, fetch_models, load_required

        cfg = WorkerConfig.from_env()
        log = configure_logging(cfg.log_level, cfg.release, cfg.env)
        required = load_required(cfg.model_schema_path)
        try:
            code = fetch_models(
                cfg.models_dir,
                required,
                accept_terms=args[1:] == ["--accept-terms"],
            )
        except FetchFailure as error:
            if error.code == 4:
                log.error("verify_failed", file=Path(required.files[0].path).name)
                print(
                    "The download didn't match the required model. Nothing was installed.",
                    file=sys.stderr,
                )
            else:
                fields = {"reason": error.reason}
                if error.status is not None:
                    fields["status"] = error.status
                log.error("fetch_failed", **fields)
                print("The model download failed. Try the setup command again.", file=sys.stderr)
            return error.code
        if code == 2:
            log.info("fetch_declined")
        else:
            log.info("models_ready", model=required.name)
        return code
    if args in (["run"], ["warmup"]):
        from streusel_convert.config import WorkerConfig
        from streusel_convert.log import configure_logging
        from streusel_convert.ml import convert, warmup

        cfg = WorkerConfig.from_env()
        log = configure_logging(cfg.log_level, cfg.release, cfg.env)
        if args == ["warmup"]:
            warmup(cfg.worker_device)
            log.info("Models loaded")
            return 0
        stop = threading.Event()
        for sig in (signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, lambda *_: stop.set())
        from streusel_convert.worker import run

        run(cfg, convert, log, stop)
        return 0
    print(
        "usage: streusel-convert health|run|warmup|fetch-models [--accept-terms]",
        file=sys.stderr,
    )
    return 2


if __name__ == "__main__":
    sys.exit(main())
