import hashlib
import io
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import pytest

from streusel_convert.models import (
    FetchFailure,
    ModelFile,
    ModelReadiness,
    RequiredModel,
    fetch_models,
    readiness,
)


class Tty(io.StringIO):
    def isatty(self):
        return True


@pytest.fixture
def served_model(tmp_path):
    content = b"small fake checkpoint"
    source = tmp_path / "source"
    source.mkdir()
    (source / "checkpoint.th").write_bytes(content)
    handler = partial(SimpleHTTPRequestHandler, directory=str(source))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    required = RequiredModel(
        "test_model",
        (
            ModelFile(
                path="test/checkpoint.th",
                url=f"http://127.0.0.1:{server.server_port}/checkpoint.th",
                sha256=hashlib.sha256(content).hexdigest(),
                bytes=len(content),
            ),
        ),
    )
    yield required
    server.shutdown()
    thread.join(timeout=2)


@pytest.fixture(autouse=True)
def fake_yaml(monkeypatch):
    def copy(required, checkpoint_dir):
        checkpoint_dir.mkdir(parents=True, exist_ok=True)
        (checkpoint_dir / f"{required.name}.yaml").write_text("models: ['test']\n")

    monkeypatch.setattr("streusel_convert.models._copy_model_yaml", copy)


def test_consent_is_required_before_any_download(tmp_path, served_model):
    models = tmp_path / "models"
    assert fetch_models(models, served_model, accept_terms=False, input_stream=io.StringIO()) == 2
    assert not models.exists()
    assert fetch_models(models, served_model, accept_terms=False, input_stream=Tty("no\n")) == 2
    assert not models.exists()
    assert fetch_models(models, served_model, accept_terms=False, input_stream=Tty("yes\n")) == 0
    assert readiness(models, served_model) == "ready"


def test_accept_flag_fetches_verified_files_and_is_idempotent(tmp_path, served_model):
    models = tmp_path / "models"
    output = io.StringIO()
    assert fetch_models(models, served_model, accept_terms=True, output=output) == 0
    checkpoint = models / "demucs" / served_model.files[0].path
    before = checkpoint.stat().st_mtime_ns
    assert fetch_models(models, served_model, accept_terms=True, output=output) == 0
    assert checkpoint.stat().st_mtime_ns == before
    assert "already set up" in output.getvalue()


def test_verification_failure_installs_nothing(tmp_path, served_model):
    wrong = RequiredModel(
        served_model.name,
        (ModelFile(**{**served_model.files[0].__dict__, "sha256": "0" * 64}),),
    )
    models = tmp_path / "models"
    with pytest.raises(FetchFailure) as caught:
        fetch_models(models, wrong, accept_terms=True)
    assert caught.value.code == 4
    assert not (models / "manifest.json").exists()
    assert not list(models.rglob("*.part"))


def test_stale_files_are_removed_and_manifest_changes_are_rechecked(tmp_path, served_model):
    models = tmp_path / "models"
    stale = models / "demucs" / "old.th"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"old")
    assert fetch_models(models, served_model, accept_terms=True) == 0
    assert not stale.exists()

    checker = ModelReadiness(models, served_model)
    assert checker.state() == "ready"
    (models / "manifest.json").write_text('{"name":"old","files":[]}\n')
    assert checker.state() == "outdated"
