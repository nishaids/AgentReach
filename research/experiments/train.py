"""Fixed experimental specifications. Never fit preprocessing on held-out rows."""

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .data import SEED, inputs, provenance, write

FEATURES = {"A": ["font_pt"], "B": ["angular_arcmin", "oblique_deg"]}
FEATURES["C"] = FEATURES["B"] + ["source_ratio"]
FEATURES["D"] = FEATURES["C"] + ["contrast", "detail", "stroke_arcmin"]
FEATURES["E"] = FEATURES["D"] + ["uncertainty_arcmin"]


def matrix(frame, keys):
    x = frame[keys].to_numpy(dtype=float, copy=True)
    if "angular_arcmin" in keys:
        i = keys.index("angular_arcmin")
        x[:, i] = np.log(x[:, i])
    return x


def fit(frame, keys):
    if frame.correct.nunique() != 2 or frame[keys].isna().any().any():
        raise ValueError("Need complete training rows with both classes")
    model = make_pipeline(
        StandardScaler(), LogisticRegression(C=1.0, max_iter=1000, random_state=SEED)
    )
    model.fit(matrix(frame, keys), frame.correct.astype(int))
    if model[-1].n_iter_.max() >= model[-1].max_iter:
        raise ValueError("Logistic regression failed to converge")
    return model


if __name__ == "__main__":
    from .export_model import artifact

    df, out = inputs()
    keys = FEATURES["E"]
    usable = df.dropna(subset=keys)
    obj = artifact(usable, keys, fit(usable, keys))
    write(out / "training.json", {"dataset": provenance(df), "fit": obj})
