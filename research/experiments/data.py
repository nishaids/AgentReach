"""One recognition task at a time, strict v1 CSV schema and indivisible cohorts."""

import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupKFold

SEED = 913
GROUPS = ["participant_id", "venue_id", "device_id"]
RANGES = {
    "font_pt": (0, None),
    "angular_arcmin": (0, 10800),
    "source_ratio": (1, 21),
    "contrast": (0, 1),
    "detail": (0, 1),
    "stroke_arcmin": (0, 10800),
    "oblique_deg": (0, 90),
    "uncertainty_arcmin": (0, None),
    "correct": (0, 1),
    "reaction_ms": (0, None),
}
COLUMNS = [
    "schemaVersion",
    "trial_id",
    *GROUPS,
    "consent_ref",
    "task",
    *RANGES,
    "pair_id",
    "phase",
]


def validate(df, *, synthetic):
    if list(df) != COLUMNS or df.empty:
        raise ValueError("Expected nonempty v1 CSV with the documented header")
    df = df.copy().reset_index(drop=True)
    if not df.schemaVersion.astype(str).eq("1").all():
        raise ValueError("Unsupported schema")
    for key in ["trial_id", *GROUPS, "consent_ref", "task", "pair_id"]:
        pattern = r"[A-Za-z0-9_-]{0,80}" if key == "pair_id" else r"[A-Za-z0-9_-]{1,80}"
        if (
            not df[key].map(lambda value: isinstance(value, str)).all()
            or not df[key].str.fullmatch(pattern).all()
        ):
            raise ValueError(f"Missing or invalid {key}")
    if not df.trial_id.is_unique or df.task.nunique() != 1:
        raise ValueError("Need unique trial IDs and one task per analysis")
    if not df.trial_id.str.startswith("SYN_").eq(synthetic).all():
        raise ValueError("Do not mix real and synthetic trials")
    if not df.phase.isin(["single", "before", "after"]).all():
        raise ValueError("Invalid phase")
    if not df.pair_id.eq("").eq(df.phase.eq("single")).all():
        raise ValueError("Only paired trials should carry pair IDs")
    paired = df.loc[df.phase.ne("single")].groupby("pair_id")
    if (
        paired.size().ne(2).any()
        or paired.phase.nunique().ne(2).any()
        or paired[GROUPS].nunique().ne(1).any().any()
    ):
        raise ValueError("Every pair must contain matching before and after trials")
    for key, (low, high) in RANGES.items():
        present = df[key].notna() & df[key].ne("")
        df[key] = pd.to_numeric(df[key], errors="coerce")
        x = df.loc[present, key]
        invalid = not np.isfinite(x).all() or (x < low).any()
        if high is not None:
            invalid |= (x > high).any()
        if key in ("font_pt", "angular_arcmin", "stroke_arcmin", "reaction_ms"):
            invalid |= (x == 0).any()
        if key == "oblique_deg":
            invalid |= (x == 90).any()
        if invalid:
            raise ValueError(f"Invalid {key}")
    if not df.correct.isin([0, 1]).all():
        raise ValueError("Outcome must be 0 or 1")
    if df.groupby("consent_ref").participant_id.nunique().max() > 1:
        raise ValueError("Do not reuse consent references across participants")
    df.attrs["origin"] = (
        "SYNTHETIC_ENGINEERING_ONLY" if synthetic else "USER_DECLARED_COLLECTED"
    )
    return df


def synthetic():
    """These arbitrary labels exercise software branches only."""
    rng = np.random.default_rng(SEED)
    rows = []
    for group in range(6):
        for n in range(12):
            pair = f"{group}_{n}"
            person = f"p{group}_{n // 4}"
            for idx, phase in enumerate(["before", "after"]):
                rows.append(
                    [
                        1,
                        f"SYN_{pair}_{idx}",
                        person,
                        f"v{group}",
                        f"d{group}",
                        "c" + person,
                        "fixture",
                        8 + n,
                        3 + n + idx,
                        1.1 + n,
                        rng.uniform(0.1, 0.9),
                        rng.uniform(0.1, 0.9),
                        0.3 + n / 10,
                        float(3 * n),
                        rng.uniform(0.03, 0.4),
                        (n + group + idx) % 2,
                        300 + n,
                        pair,
                        phase,
                    ]
                )
    return validate(pd.DataFrame(rows, columns=COLUMNS), synthetic=True)


def components(df):
    # Connected components across all three ID domains. A tuple of IDs alone
    # would let the same participant appear with a different phone in test.
    root = list(range(len(df)))

    def find(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i

    for column in GROUPS:
        first = {}
        for i, key in enumerate(df[column]):
            root[find(i)] = find(first.setdefault(key, i))
    return np.array([find(i) for i in range(len(df))])


def folds(df):
    groups = components(df)
    if len(set(groups)) < 3:
        raise ValueError(
            "Need at least three disconnected participant/venue/device cohorts"
        )
    for a, b in GroupKFold(n_splits=min(5, len(set(groups)))).split(df, groups=groups):
        train, test = df.iloc[a], df.iloc[b]
        for col in GROUPS:
            if not set(train[col]).isdisjoint(test[col]):
                raise RuntimeError("Leakage detected")
        yield train, test


def provenance(df):
    digest = hashlib.sha256(
        df.to_csv(index=False, lineterminator="\n").encode()
    ).hexdigest()
    return {
        "schemaVersion": 1,
        "validated": False,
        "mode": "C",
        "source": df.attrs["origin"],
        "dataset_sha256": digest,
        "seed": SEED,
        "task": df.task.iloc[0],
        "n": len(df),
    }


def read_trials(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream, strict=True)
        if next(reader, None) != COLUMNS:
            raise ValueError("Unexpected header")
        rows = list(reader)
        if any(len(row) != len(COLUMNS) for row in rows):
            raise ValueError("CSV column count mismatch")
        return validate(pd.DataFrame(rows, columns=COLUMNS), synthetic=False)


def inputs():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--synthetic", action="store_true")
    mode.add_argument("--collected", type=Path)
    parser.add_argument("--out", type=Path, default=Path("exports"))
    args = parser.parse_args()
    frame = synthetic() if args.synthetic else read_trials(args.collected)
    base = (
        args.out
        / ("synthetic" if args.synthetic else "collected")
        / provenance(frame)["dataset_sha256"][:16]
    )
    base.mkdir(parents=True, exist_ok=True)
    return frame, base


def write(path, obj):
    path.write_text(json.dumps(obj, allow_nan=False, indent=2) + "\n", encoding="utf8")
    print(path)
