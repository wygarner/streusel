import json
import signal
import sys
import threading

from streusel_convert.health import health


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if args == ["health"]:
        print(json.dumps(health()))
        return 0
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
    print("usage: streusel-convert health|run|warmup", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
