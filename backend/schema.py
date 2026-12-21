import json
from pathlib import Path

from app.contracts import Measurement, Profile

for cls in [Profile, Measurement]:
    schema = cls.model_json_schema()
    schema["$schema"] = "https://json-schema.org/draft/2020-12/schema"
    if cls is Profile:
        schema["if"] = {"properties": {"isDemo": {"const": True}}}
        schema["then"] = {"properties": {"capture": {"type": "null"}}}
    else:
        schema["if"] = {"properties": {"evidenceType": {"const": "unknown"}}}
        schema["then"] = {
            "properties": {
                "value": {"type": "null"},
                "uncertainty": {"type": "null"},
                "measurementQuality": {
                    "enum": ["insufficient", "unsupported", "recapture_required"]
                },
            }
        }
        schema["else"] = {"properties": {"value": {"type": "number"}}}
    (
        Path(__file__).resolve().parents[1]
        / "packages/contracts"
        / (cls.__name__.lower() + ".schema.json")
    ).write_text(json.dumps(schema, indent=2) + "\n", encoding="utf-8")
