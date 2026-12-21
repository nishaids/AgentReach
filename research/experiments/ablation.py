"""Remove one feature at a time and hold evaluation rows fixed across variants."""

from .data import inputs, write
from .evaluate import evaluate
from .train import FEATURES


def ablate(frame):
    keys = FEATURES["E"]
    specs = {"full": keys}
    for omitted in keys:
        specs["without_" + omitted] = [k for k in keys if k != omitted]
    complete = frame[keys].notna().all(axis=1)
    if not complete.any():
        raise ValueError("No complete rows for ablation")
    # An excluded row can still connect distinct cohorts. Keep its IDs
    # until the group split has been fixed, then drop it from every fit.
    result = evaluate(frame, specs, required_keys=keys)
    result["excluded_rows"] = int((~complete).sum())
    return result


if __name__ == "__main__":
    frame, out = inputs()
    write(out / "ablation.json", ablate(frame))
