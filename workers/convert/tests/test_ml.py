"""End-to-end pipeline on synthesized audio. Needs the `ml` extra: run inside the worker image."""

import os
from collections import Counter

import pytest

pytest.importorskip("demucs")
pytestmark = pytest.mark.ml

import soundfile as sf  # noqa: E402

from streusel_convert.config import WorkerConfig  # noqa: E402
from streusel_convert.contract import validate_result  # noqa: E402
from streusel_convert.ml import convert  # noqa: E402
from streusel_convert.pipeline import TooLong  # noqa: E402

from .fixtures import BASS_NOTES, SR, synth_track  # noqa: E402

SCHEMA = WorkerConfig.from_env(os.environ).schema_path


@pytest.fixture(scope="module")
def track(tmp_path_factory):
    path = tmp_path_factory.mktemp("audio") / "fixture.wav"
    sf.write(path, synth_track(8.0), SR)
    return path


@pytest.fixture(scope="module")
def result(track):
    stages = []
    duration, result = convert(
        track,
        max_seconds=60,
        device="cpu",
        models_dir=WorkerConfig.from_env(os.environ).models_dir,
        on_stage=stages.append,
    )
    assert stages == ["separating", "transcribing"]
    assert duration == pytest.approx(8.0, abs=0.1)
    return result


def test_result_matches_the_contract(result):
    validate_result(result, SCHEMA)


def test_vocals_are_never_transcribed_and_stems_are_the_four_stem_set(result):
    # #66 keeps htdemucs after the six-stem CPU benchmark hit its stop rule. Vocals are separated
    # but never become notes; guitar/piano separation is deferred to #81.
    stems = {n["stem"] for n in result["notes"]}
    assert "vocals" not in stems
    assert stems <= {"drums", "bass", "other"}


def test_result_carries_a_downbeat_and_sections(result):
    assert result["downbeatSec"] is None or 0 <= result["downbeatSec"] < 2.0
    assert len(result["sections"]) >= 1
    assert result["sections"][0]["group"] == 0
    assert result["sections"][-1]["endSec"] <= result["durationSec"]


def test_bass_pitches_are_within_a_semitone(result):
    bass = [n["midi"] for n in result["notes"] if n["stem"] == "bass"]
    assert len(bass) >= 8
    close = [m for m in bass if min(abs(m - expected) for expected in BASS_NOTES) <= 1]
    assert len(close) / len(bass) >= 0.8, Counter(bass)


def test_drum_hits_are_classified(result):
    # 8 s at 120 BPM: kicks on beats 1 and 3 (8), snares on 2 and 4 (8), hats on every 8th (16).
    hits = Counter(n["hit"] for n in result["notes"] if n["stem"] == "drums")
    assert hits["kick"] >= 6, hits
    assert hits["snare"] >= 6, hits
    assert hits["hihat"] >= 10, hits
    assert hits["kick"] <= 9 and hits["snare"] <= 10, hits


def test_classify_hits_rules():
    from streusel_convert.ml import classify_hits

    # (low, body, total) added energy
    assert classify_hits([(9, 0.5, 10), (0.2, 3, 5), (0.1, 0.1, 4), (0.9, 0, 1)]) == [
        "kick",
        "snare",
        "hihat",
        "hihat",  # mostly low end but far quieter than the loudest kick: bleed, not a kick
    ]


def test_tempo_is_close_to_120(result):
    tempo = result["tempoBpm"]
    # Beat trackers often report half or double time.
    assert tempo is not None and min(abs(tempo - t) for t in (60, 120, 240)) <= 5, tempo


def test_too_long_is_enforced_before_separation(track):
    stages = []
    with pytest.raises(TooLong):
        convert(
            track,
            max_seconds=5,
            device="cpu",
            models_dir=WorkerConfig.from_env(os.environ).models_dir,
            on_stage=stages.append,
        )
    assert stages == []
