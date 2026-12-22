"""Independent research evaluation. Keep the deployment lock closed in all modes."""

import argparse
from importlib.metadata import version
from pathlib import Path

import numpy as np

from .data import (
    GROUPS,
    SEED,
    components,
    provenance,
    read_trials,
    synthetic,
    validate,
    write,
)
from .evaluate import evaluate, metrics, plot
from .train import FEATURES, fit, matrix

REPLICATES = 2000
INTERACTION = "log1p_stroke_times_detail"
SPECS = {**FEATURES, "F": [*FEATURES["E"], INTERACTION]}


def partition(frame):
    origin = frame.attrs.get("origin")
    if origin not in {"USER_DECLARED_COLLECTED", "SYNTHETIC_ENGINEERING_ONLY"}:
        raise ValueError("Require a declared data source")
    return validate(frame, synthetic=origin == "SYNTHETIC_ENGINEERING_ONLY")


def check_separation(development, holdout):
    if development.attrs["origin"] != holdout.attrs["origin"]:
        raise ValueError("Mixed sources are ineligible")
    if development.task.iloc[0] != holdout.task.iloc[0]:
        raise ValueError("Task mismatch")
    for key in [*GROUPS, "trial_id", "consent_ref", "pair_id"]:
        ids = set(development[key]) - {""}
        if not ids.isdisjoint(holdout[key]):
            raise ValueError(f"Cross-partition overlap in {key}")


def select_reference(development):
    diagnostic = evaluate(development, {k: FEATURES[k] for k in "ABC"})
    if not diagnostic["matched_n"] or any(
        fold["status"] != "HELD_OUT"
        for model in diagnostic["models"].values()
        for fold in model["by_fold"]
    ):
        raise ValueError("Insufficient development folds for reference selection")
    scores = diagnostic["matched_brier"]
    return {
        "reference": min(scores, key=scores.get),
        "development_matched_brier": scores,
        "development_matched_n": diagnostic["matched_n"],
        "development_folds": diagnostic["folds"],
    }


def add_interaction(frame):
    # Fixed in advance. This interaction term has no fitted scale or threshold.
    return frame.assign(**{INTERACTION: np.log1p(frame.stroke_arcmin) * frame.detail})


def score_partition(train, test, keys):
    a, b = train.dropna(subset=keys), test.dropna(subset=keys)
    predictions = np.full(len(test), np.nan)
    inside = np.zeros(len(test), dtype=bool)
    result = {
        "keys": keys,
        "training_n": len(a),
        "n": 0,
        "coverage": 0.0,
        "outside_train_ranges": 0,
        "in_range_coverage": 0.0,
        "in_range": {"n": 0, "status": "INSUFFICIENT_INFORMATION"},
    }
    if a.correct.nunique() != 2 or b.empty:
        result["status"] = "INSUFFICIENT_INFORMATION"
        return result, predictions, inside
    estimator = fit(a, keys)
    predicted = estimator.predict_proba(matrix(b, keys))[:, 1]
    predictions[b.index] = predicted
    within = ((b[keys] >= a[keys].min()) & (b[keys] <= a[keys].max())).all(axis=1)
    inside[b.index] = within
    result.update(metrics(b.correct, predicted))
    result.update(
        coverage=len(b) / len(test),
        outside_train_ranges=int((~within).sum()),
        in_range_coverage=float(inside.mean()),
    )
    if inside.any():
        result["in_range"] = metrics(test.correct[inside], predictions[inside])
    return result, predictions, inside


def paired_bootstrap(errors, groups, contrasts):
    """Resample entire test components. The fitted models stay fixed."""
    ids, index = np.unique(groups, return_inverse=True)
    names = list(errors)
    counts = np.bincount(index)
    totals = np.column_stack([np.bincount(index, weights=errors[k]) for k in names])
    averages = totals.sum(axis=0) / counts.sum()
    draws = None
    if len(ids) >= 3:
        rng = np.random.default_rng(SEED)
        draws = np.empty((REPLICATES, len(names)))
        # Keep the peak selection array bounded as the number of cohorts grows.
        batch = max(1, min(REPLICATES, 100000 // len(ids)))
        for start in range(0, REPLICATES, batch):
            chunk = draws[start : start + batch]
            selected = rng.integers(0, len(ids), size=(len(chunk), len(ids)))
            chunk[:] = (
                totals[selected].sum(axis=1) / counts[selected].sum(axis=1)[:, None]
            )

    def interval(values):
        return np.quantile(values, [0.025, 0.975]).tolist()

    result = {
        "groups": len(ids),
        "n": len(index),
        "replicates": 0 if draws is None else REPLICATES,
        "method": "paired connected-component percentile bootstrap, 95%, conditional on fitted models",
        "matched_brier": {name: float(averages[i]) for i, name in enumerate(names)},
        "brier_intervals": {
            name: interval(draws[:, i]) if draws is not None else None
            for i, name in enumerate(names)
        },
        "contrasts": {},
    }
    for label, (alternative, reference) in contrasts.items():
        i, j = names.index(alternative), names.index(reference)
        difference = averages[j] - averages[i]
        relative_interval = None
        # Never discard zero-denominator replicates to obtain a favorable interval.
        if draws is not None and (draws[:, j] > 0).all():
            relative_interval = interval(
                100 * (draws[:, j] - draws[:, i]) / draws[:, j]
            )
        result["contrasts"][label] = {
            "reference": reference,
            "alternative": alternative,
            "brier_reduction": float(difference),
            "brier_reduction_interval": interval(draws[:, j] - draws[:, i])
            if draws is not None
            else None,
            "relative_brier_reduction_pct": float(100 * difference / averages[j])
            if averages[j]
            else None,
            "relative_brier_reduction_pct_interval": relative_interval,
        }
    return result


def compare_holdout(development, holdout):
    development = partition(development)
    holdout = partition(holdout)
    check_separation(development, holdout)
    selection = select_reference(development)
    reference = selection["reference"]
    contrasts = {f"{key}_vs_{reference}": (key, reference) for key in "DEF"}
    contrasts["F_vs_E"] = ("F", "E")
    groups = components(holdout)
    test = add_interaction(holdout)
    train = add_interaction(development)
    result = {
        **provenance(holdout),
        "evaluation": "separate_holdout_v1",
        "development": provenance(development),
        "selection": selection,
        "test_components": len(np.unique(groups)),
        "config": {
            "standardize": "training only",
            "logistic_C": 1.0,
            "max_iter": 1000,
            "interaction": "log1p(stroke_arcmin) * detail",
            "threshold": 0.5,
            "high_confidence": 0.9,
            "libraries": {
                k: version(k) for k in ("numpy", "pandas", "scikit-learn", "scipy")
            },
        },
        "models": {},
    }
    predictions = {}
    matched_in_range = np.ones(len(test), dtype=bool)
    for name, keys in SPECS.items():
        scores, predictions[name], inside = score_partition(train, test, keys)
        result["models"][name] = scores
        matched_in_range &= inside
    matched = np.isfinite(np.vstack(list(predictions.values()))).all(axis=0)
    for prefix, mask in [("", matched), ("in_range_", matched_in_range)]:
        result[f"matched_{prefix}n"] = int(mask.sum())
        result[f"{prefix}comparison"] = None
        if mask.any():
            actual = test.correct.to_numpy()[mask]
            errors = {name: (p[mask] - actual) ** 2 for name, p in predictions.items()}
            result[f"{prefix}comparison"] = paired_bootstrap(
                errors, groups[mask], contrasts
            )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--synthetic", action="store_true")
    mode.add_argument(
        "--collected", nargs=2, type=Path, metavar=("DEVELOPMENT", "HOLDOUT")
    )
    parser.add_argument("--out", type=Path, default=Path("exports"))
    args = parser.parse_args()
    if args.synthetic:
        frame = synthetic()
        group = components(frame)
        reserved = np.isin(group, np.unique(group)[3:])
        development, holdout = frame.loc[~reserved], frame.loc[reserved]
    else:
        development, holdout = map(read_trials, args.collected)
    result = compare_holdout(development, holdout)
    origin = "synthetic" if args.synthetic else "collected"
    run = (
        result["development"]["dataset_sha256"][:16]
        + "-"
        + result["dataset_sha256"][:16]
    )
    directory = args.out / origin / run
    directory.mkdir(parents=True, exist_ok=True)
    write(directory / "holdout.json", result)
    plot(result, directory / "holdout-calibration.png")


if __name__ == "__main__":
    main()
