import json
from pathlib import Path

import jsonschema
import pytest

from app.contracts import Measurement, Profile
from app.records import Venue

root = Path(__file__).resolve().parents[2] / "packages"
profile = json.loads((root / "fixtures/android.json").read_text())


def test_profile():
    assert Profile.model_validate(profile).model_dump() == profile
    for invalid in (
        {"capture": {}},
        {"isDemo": True},
        {"distanceM": 0},
        {"offsetM": float("nan")},
        {"extra": "field"},
        {"schemaVersion": 2},
    ):
        with pytest.raises(ValueError):
            Profile.model_validate(profile | invalid)


def test_unknown():
    x = {
        "schemaVersion": 1,
        "measurementId": "a",
        "metric": "x",
        "unit": "ratio",
        "method": "unknown",
        "evidenceType": "unknown",
        "measurementQuality": "unsupported",
        "sourceInputs": [],
        "uncertainty": None,
        "createdAt": profile["createdAt"],
        "limitations": [],
        "value": None,
    }
    assert Measurement.model_validate(x).value is None
    for invalid in (
        {"value": 0},
        {"uncertainty": {"low": 0, "high": 1}},
        {"evidenceType": "simulated"},
        {"measurementQuality": "valid"},
    ):
        with pytest.raises(ValueError):
            Measurement.model_validate(x | invalid)


def test_entities():
    v = Venue(id="a", name="A", schemaVersion=1, displayId="b", isDemo=True)
    jsonschema.validate(
        v.model_dump(), json.loads((root / "contracts/records.schema.json").read_text())
    )
