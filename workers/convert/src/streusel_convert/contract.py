import json
from functools import cache
from pathlib import Path

from jsonschema import Draft202012Validator


class InvalidResult(Exception):
    pass


@cache
def _validator(schema_path: Path) -> Draft202012Validator:
    return Draft202012Validator(json.loads(schema_path.read_text()))


def validate_result(result: dict, schema_path: Path) -> None:
    """Checks a ConversionResult against the schema generated from @streusel/shared.

    Also checks what JSON Schema cannot express, as the shared zod refinements do: pitched notes end
    after they start, and sections (#66) each end after they start, in order, without overlapping.
    """
    errors = list(_validator(schema_path).iter_errors(result))
    if errors:
        raise InvalidResult(f"{len(errors)} schema errors, first at {list(errors[0].path)}")
    for note in result["notes"]:
        if note["kind"] == "pitched" and note["endSec"] <= note["startSec"]:
            raise InvalidResult("pitched note ends before it starts")
    previous_end = None
    for section in result.get("sections", []):
        if section["endSec"] <= section["startSec"]:
            raise InvalidResult("section ends before it starts")
        if previous_end is not None and section["startSec"] < previous_end:
            raise InvalidResult("sections out of order or overlapping")
        previous_end = section["endSec"]
