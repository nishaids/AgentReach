"""Independent oracle for Rust JSON dispatch. Run from core/rust with Cargo on PATH."""
import json
import math
from pathlib import Path
from subprocess import run

FIXTURE = Path(__file__).resolve().parents[3] / "packages/fixtures/golden.json"
f = json.loads(FIXTURE.read_text(encoding="utf-8"))
units = {"mm": 0.001, "cm": 0.01, "m": 1, "in": 0.0254, "ft": 0.3048}


def metres(length):
    return length["value"] * units[length["unit"]]


def direction(point, eye):
    return tuple(x - y for x, y in zip(point, eye))


cases = []
for row in f["frontal_angular_height"]:
    h, d = metres(row["letter_height"]), metres(row["viewing_distance"])
    ref = math.degrees(2 * math.atan(h / (2 * d))) * 60
    cases.append((dict(op="angular", height_m=h, distance_m=d), ref))
for row in f["off_axis_vector_angle"]:
    a = direction(row["p1_m"], row["eye_m"])
    b = direction(row["p2_m"], row["eye_m"])
    cosine = sum(x * y for x, y in zip(a, b)) / (math.hypot(*a) * math.hypot(*b))
    req = {k: row[k] for k in ("eye_m", "p1_m", "p2_m")}
    cases.append((dict(op="span", **req), math.degrees(math.acos(cosine)) * 60))

payload = "".join(json.dumps(q) + "\n" for q, _ in cases)
proc = run(["cargo", "run", "--quiet", "--example", "evaluate"], input=payload,
           text=True, stdout=-1, check=True)
rows = proc.stdout.splitlines()
assert len(rows) == len(cases)
for result, (query, expected) in zip(rows, cases):
    assert abs(json.loads(result)["value"] - expected) < 1e-6, query
print(f"Matched {len(cases)} independent angular calculations within 1e-6 arcmin.")

