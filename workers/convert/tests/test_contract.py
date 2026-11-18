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
