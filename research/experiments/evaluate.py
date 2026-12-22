"""Out-of-fold evaluation. Every spec uses the same group partition."""

import numpy as np
from sklearn.metrics import log_loss

from .data import folds, inputs, provenance, write
from .train import FEATURES, fit, matrix


def metrics(y, p):
    y, p = np.asarray(y), np.asarray(p, dtype=float)
    if (
        y.ndim != 1
        or y.shape != p.shape
        or not y.size
        or not np.isin(y, [0, 1]).all()
        or not np.isfinite(p).all()
        or ((p < 0) | (p > 1)).any()
    ):
        raise ValueError("Need aligned binary outcomes and finite probabilities")
    y = y.astype(int)
    calibration = []
    bins = np.minimum((p * 10).astype(int), 9)
    ece = 0.0
    for group in np.unique(bins):
        mask = bins == group
        observed, predicted = float(y[mask].mean()), float(p[mask].mean())
        calibration.append(
            {
                "bin": int(group),
                "n": int(mask.sum()),
                "predicted": predicted,
                "observed": observed,
            }
        )
        ece += abs(predicted - observed) * float(mask.mean())
    high = p >= 0.9
    err = np.abs(p - y)
    positive = p >= 0.5
    true_positive = int((positive & (y == 1)).sum())
    return {
        "n": len(y),
        "accuracy": float((positive == y).mean()),
        "precision": true_positive / int(positive.sum()) if positive.any() else None,
        "recall": true_positive / int(y.sum()) if y.any() else None,
        "brier": float((err**2).mean()),
        "mean_absolute": float(err.mean()),
        "p95_absolute": float(np.percentile(err, 95)),
        "log_loss": float(log_loss(y, p, labels=[0, 1])),
        "ece": ece,
        "calibration": calibration,
        "high_confidence_n": int(high.sum()),
        "false_high_confidence": float((1 - y[high]).mean()) if high.any() else None,
    }


def evaluate(frame, specs=FEATURES, *, required_keys=None):
    frame = frame.reset_index(drop=True)
    parts = list(folds(frame))
    result = dict(**provenance(frame), folds=len(parts), models={})
    predictions = {}
    y = frame.correct.to_numpy()
    for name, keys in specs.items():
        p = np.full(len(frame), np.nan)
        scores = []
        outside = np.zeros(len(frame), dtype=bool)
        required = list(dict.fromkeys([*keys, *(required_keys or [])]))
        for number, (train, test) in enumerate(parts):
            a, b = train.dropna(subset=required), test.dropna(subset=required)
            if b.empty or a.correct.nunique() != 2:
                scores.append(
                    {"fold": number, "status": "INSUFFICIENT_INFORMATION", "n": 0}
                )
                continue
            model = fit(a, keys)
            pred = model.predict_proba(matrix(b, keys))[:, 1]
            p[b.index] = pred
            outside[b.index] = (
                (b[keys] < a[keys].min()) | (b[keys] > a[keys].max())
            ).any(axis=1)
            scores.append(
                dict(fold=number, status="HELD_OUT", **metrics(b.correct, pred))
            )
        mask = np.isfinite(p)
        supported = mask & ~outside
        in_range = (
            metrics(y[supported], p[supported])
            if supported.any()
            else {"n": 0, "status": "INSUFFICIENT_INFORMATION"}
        )
        score = (
            metrics(y[mask], p[mask])
            if mask.any()
            else {"status": "INSUFFICIENT_INFORMATION", "n": 0}
        )
        result["models"][name] = dict(
            **score,
            keys=keys,
            coverage=float(mask.mean()),
            by_fold=scores,
            outside_train_ranges=int(outside.sum()),
            in_range=in_range,
            in_range_coverage=float(supported.mean()),
        )
        predictions[name] = p
    # Paired error deltas only where every candidate made a prediction.
    common = np.isfinite(np.vstack(list(predictions.values()))).all(axis=0)
    result["matched_n"] = int(common.sum())
    if common.any():
        errors = {
            k: float(((p[common] - y[common]) ** 2).mean())
            for k, p in predictions.items()
        }
        result["matched_brier"] = errors
        if set("ABCDE") == set(specs):
            baseline = min(errors[k] for k in "ABC")
            result["relative_brier_reduction_pct"] = {
                k: (baseline - errors[k]) * 100 / baseline if baseline > 0 else None
                for k in "DE"
            }
    return result


def plot(result, path):
    from matplotlib.figure import Figure

    fig = Figure(figsize=(8, 6), layout="constrained")
    ax = fig.subplots()
    ax.plot([0, 1], [0, 1], color="gray", linestyle="--", label="Reference")
    for name, model in result["models"].items():
        if model["n"]:
            points = model["calibration"]
            ax.plot(
                [x["predicted"] for x in points],
                [x["observed"] for x in points],
                marker="o",
                label=f"{name}  n={model['n']}",
            )
    ax.set(
        xlabel="Mean estimated probability",
        ylabel="Observed fraction correct",
        xlim=(-0.04, 1.04),
        ylim=(-0.04, 1.04),
        title=result["source"] + "  /  unvalidated",
    )
    ax.legend(loc="best")
    fig.savefig(path, dpi=160)


if __name__ == "__main__":
    frame, out = inputs()
    result = evaluate(frame)
    write(out / "evaluation.json", result)
    plot(result, out / "calibration.png")
