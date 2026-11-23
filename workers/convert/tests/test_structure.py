"""Song structure on synthesized songs (#66, task brief E6). Needs librosa: run in the worker image.

Runs `detect_structure` on the mix directly, without Demucs. Thresholds were tuned on these
synthesized songs only; real recordings are checked by hand (product AC 13).
"""

import os

import pytest

pytest.importorskip("librosa")
pytestmark = pytest.mark.ml

import numpy as np  # noqa: E402

from streusel_convert.config import WorkerConfig  # noqa: E402
from streusel_convert.contract import validate_result  # noqa: E402
from streusel_convert.structure import detect_structure  # noqa: E402

from .fixtures import BPM, FORM, SECTION_BARS, SR, synth_form  # noqa: E402

BAR_SEC = 4 * 60 / BPM
SCHEMA = WorkerConfig.from_env(os.environ).schema_path


def groups_of(form: str) -> list[int]:
    order: dict[str, int] = {}
    return [order.setdefault(letter, len(order)) for letter in form]


@pytest.mark.parametrize("pickup_beats", [0, 3])
def test_sections_and_repeats_of_a_song_form(pickup_beats):
    structure = detect_structure(synth_form(pickup_beats=pickup_beats), SR, float(BPM))
    assert not structure.fell_back
    lead = pickup_beats * 60 / BPM
    assert structure.downbeat_sec == pytest.approx(lead, abs=0.1)
    starts = [s["startSec"] for s in structure.sections]
    expected = [lead + i * SECTION_BARS * BAR_SEC for i in range(len(FORM))]
    assert len(starts) == len(expected), starts
    for got, want in zip(starts, expected, strict=True):
        assert abs(got - want) <= BAR_SEC + 0.1, (starts, expected)  # within one bar
    assert [s["group"] for s in structure.sections] == groups_of(FORM)


@pytest.mark.parametrize("form", ["AABA", "ABACABA"])
def test_other_forms_letter_repeats_alike(form):
    structure = detect_structure(synth_form(form=form, pickup_beats=3), SR, float(BPM))
    assert [s["group"] for s in structure.sections] == groups_of(form)


def test_a_song_without_repeats_is_one_section():
    structure = detect_structure(synth_form(form="ABCDE", pickup_beats=3), SR, float(BPM))
    assert not structure.fell_back
    assert [s["group"] for s in structure.sections] == [0]


def test_a_short_clip_falls_back_to_one_section():
    clip = synth_form(form="A", bars=4)
    structure = detect_structure(clip, SR, float(BPM))
    assert structure.fell_back
    assert len(structure.sections) == 1
    assert structure.sections[0]["endSec"] == pytest.approx(len(clip) / SR, abs=0.01)


def test_any_failure_falls_back_to_one_section():
    broken = np.full(SR * 10, np.nan, dtype=np.float32)
    structure = detect_structure(broken, SR, float(BPM))
    assert structure.fell_back
    assert structure.downbeat_sec is None
    assert structure.sections == [{"startSec": 0.0, "endSec": 10.0, "group": 0}]


def test_kicks_choose_the_downbeat():
    lead = 3 * 60 / BPM
    kicks = [lead + i * BAR_SEC for i in range(len(FORM) * SECTION_BARS)]
    structure = detect_structure(synth_form(pickup_beats=3), SR, float(BPM), kick_times=kicks)
    assert structure.downbeat_sec == pytest.approx(lead, abs=0.1)


def test_the_result_matches_the_contract():
    structure = detect_structure(synth_form(), SR, float(BPM))
    result = {
        "durationSec": len(FORM) * SECTION_BARS * BAR_SEC,
        "tempoBpm": float(BPM),
        "notes": [],
        "downbeatSec": structure.downbeat_sec,
        "sections": structure.sections,
    }
    validate_result(result, SCHEMA)
