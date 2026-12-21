"""Paired descriptive changes only, with explicit matching checks."""

from .data import GROUPS, inputs, provenance, write


def compare(frame):
    subset = frame[frame.phase != "single"]
    if subset.empty:
        return dict(**provenance(frame), pairs=0, status="INSUFFICIENT_INFORMATION")
    if subset.duplicated(["pair_id", "phase"]).any():
        raise ValueError("Duplicate pair phase")
    a, b = [
        subset[subset.phase == phase].set_index("pair_id").sort_index()
        for phase in ["before", "after"]
    ]
    if not a.index.equals(b.index) or not a[GROUPS + ["task"]].equals(
        b[GROUPS + ["task"]]
    ):
        raise ValueError("Pairs must match participant, venue, device and task")
    delta = b.correct.astype(float) - a.correct
    latency = (b.reaction_ms - a.reaction_ms).dropna()
    return dict(
        **provenance(frame),
        pairs=len(a),
        correctness_delta=float(delta.mean()),
        participant_weighted_delta=float(delta.groupby(a.participant_id).mean().mean()),
        changed_to_correct=int((delta > 0).sum()),
        changed_to_incorrect=int((delta < 0).sum()),
        latency_pairs=len(latency),
        reaction_change_ms=float(latency.mean()) if len(latency) else None,
    )


if __name__ == "__main__":
    frame, out = inputs()
    write(out / "interventions.json", compare(frame))
