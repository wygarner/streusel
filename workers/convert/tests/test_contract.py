import os

import pytest

from streusel_convert.config import WorkerConfig
from streusel_convert.contract import InvalidResult, validate_result

SCHEMA = WorkerConfig.from_env(os.environ).schema_path

VALID = {
    "durationSec": 8.0,
    "tempoBpm": 120.0,
    "notes": [
        {
            "kind": "pitched",
            "stem": "bass",
            "startSec": 0,
            "endSec": 0.5,
            "midi": 36,
            "velocity": 0.8,
        },
        {"kind": "drum", "stem": "drums", "startSec": 0, "hit": "kick", "velocity": 1},
    ],
}


def test_schema_file_is_the_generated_one():
    assert SCHEMA.is_file(), "run `pnpm --filter @streusel/shared schema`"


def test_valid_result_passes():
    validate_result(VALID, SCHEMA)


@pytest.mark.parametrize(
    "note",
    [
        {
            "kind": "pitched",
            "stem": "bass",
            "startSec": 0,
            "endSec": 0.5,
            "midi": 128,
            "velocity": 1,
        },
        {
            "kind": "pitched",
            "stem": "drums",
            "startSec": 0,
            "endSec": 0.5,
            "midi": 36,
            "velocity": 1,
        },
        {"kind": "drum", "stem": "drums", "startSec": 0, "hit": "cowbell", "velocity": 1},
        {
            "kind": "pitched",
            "stem": "bass",
            "startSec": 1,
            "endSec": 0.5,
            "midi": 36,
            "velocity": 1,
        },
    ],
)
def test_invalid_notes_fail(note):
    with pytest.raises(InvalidResult):
        validate_result({**VALID, "notes": [note]}, SCHEMA)


# #66: guitar and piano stems, a downbeat and sections. Results without them stay valid.
STRUCTURED = {
    **VALID,
    "notes": [
        *VALID["notes"],
        {
            "kind": "pitched",
            "stem": "guitar",
            "startSec": 0,
            "endSec": 0.5,
            "midi": 52,
            "velocity": 0.7,
        },
        {
            "kind": "pitched",
            "stem": "piano",
            "startSec": 0,
            "endSec": 1,
            "midi": 60,
            "velocity": 0.6,
        },
    ],
    "downbeatSec": 0.25,
    "sections": [
        {"startSec": 0.25, "endSec": 4.25, "group": 0},
        {"startSec": 4.25, "endSec": 8, "group": 1},
    ],
}


def test_structured_result_passes():
    validate_result(STRUCTURED, SCHEMA)
    validate_result({**STRUCTURED, "downbeatSec": None}, SCHEMA)


def test_older_result_with_vocal_notes_still_passes():
    vocal = {**VALID["notes"][0], "stem": "vocals"}
    validate_result({**VALID, "notes": [vocal]}, SCHEMA)


@pytest.mark.parametrize(
    "sections",
    [
        [{"startSec": 4, "endSec": 2, "group": 0}],
        [{"startSec": 0, "endSec": 4, "group": 0}, {"startSec": 3, "endSec": 8, "group": 1}],
        [{"startSec": 4, "endSec": 8, "group": 1}, {"startSec": 0, "endSec": 4, "group": 0}],
        [{"startSec": 0, "endSec": 4, "group": 26}],
        [{"startSec": 0, "endSec": 4, "group": 0.5}],
        [{"startSec": 0, "endSec": 4}],
        [{"startSec": i, "endSec": i + 1, "group": 0} for i in range(65)],
    ],
)
def test_invalid_sections_fail(sections):
    with pytest.raises(InvalidResult):
        validate_result({**STRUCTURED, "sections": sections}, SCHEMA)


@pytest.mark.parametrize("extra", [{"downbeatSec": -1}, {"downbeatSec": "0"}])
def test_invalid_downbeat_fails(extra):
    with pytest.raises(InvalidResult):
        validate_result({**STRUCTURED, **extra}, SCHEMA)
