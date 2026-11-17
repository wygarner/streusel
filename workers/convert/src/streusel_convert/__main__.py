import json
import sys

from streusel_convert.health import health


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if args == ["health"]:
        print(json.dumps(health()))
        return 0
    print("usage: streusel-convert health", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
