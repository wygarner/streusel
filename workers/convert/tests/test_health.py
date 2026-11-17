import json

from streusel_convert.__main__ import main
from streusel_convert.health import health


def test_health_reports_release(monkeypatch):
    monkeypatch.setenv("RELEASE", "abc123")
    assert health() == {"status": "ok", "service": "worker", "release": "abc123"}


def test_cli_health_prints_json(capsys, monkeypatch):
    monkeypatch.delenv("RELEASE", raising=False)
    assert main(["health"]) == 0
    assert json.loads(capsys.readouterr().out)["release"] == "dev"


def test_cli_rejects_unknown_command():
    assert main(["nope"]) == 2
