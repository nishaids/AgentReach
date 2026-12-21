"""Research-only adapter. Model D (validated prediction) is unavailable."""

import hashlib
import json
import math
import re
import sys

import numpy as np
from scipy.special import expit

from .data import RANGES, inputs, provenance, write
from .train import FEATURES, fit


def artifact(frame, keys, model):
    scaler, lr = model.steps[0][1], model.steps[1][1]
    weights = lr.coef_[0] / scaler.scale_
    intercept = float(lr.intercept_[0] - weights @ scaler.mean_)
    ranges = {k: [float(frame[k].min()), float(frame[k].max())] for k in keys}
    return dict(
        **provenance(frame),
        model="logistic-1",
        keys=keys,
        ranges=ranges,
        log_transform=["angular_arcmin"],
        weights=weights.tolist(),
        intercept=intercept,
        scaling="StandardScaler folded into weights and intercept",
        model_card="docs/MODEL_CARD.md",
    )


def finite(value):
    return type(value) in (float, int) and abs(value) <= sys.float_info.max


def check_model(model):
    if (
        not isinstance(model, dict)
        or model.get("validated") is not False
        or model.get("mode") != "C"
        or model.get("model") != "logistic-1"
        or model.get("schemaVersion") != 1
        or type(model["schemaVersion"]) is not int
        or model.get("source")
        not in ["SYNTHETIC_ENGINEERING_ONLY", "USER_DECLARED_COLLECTED"]
        or model.get("model_card") != "docs/MODEL_CARD.md"
        or not isinstance(model.get("task"), str)
        or not model["task"]
        or not isinstance(model.get("dataset_sha256"), str)
        or not re.fullmatch("[a-f0-9]{64}", model["dataset_sha256"])
        or model.get("keys") != FEATURES["E"]
        or model.get("log_transform") != ["angular_arcmin"]
    ):
        raise ValueError("Unsupported research model")
    weights = model.get("weights")
    ranges = model.get("ranges")
    if (
        not isinstance(weights, list)
        or len(weights) != len(model["keys"])
        or not all(finite(w) for w in weights)
        or not finite(model.get("intercept"))
        or not isinstance(ranges, dict)
        or set(ranges) != set(model["keys"])
    ):
        raise ValueError("Invalid research coefficients or missing feature ranges")
    for key, bounds in ranges.items():
        if (
            not isinstance(bounds, list)
            or len(bounds) != 2
            or not all(finite(x) for x in bounds)
        ):
            raise ValueError("Invalid feature range")
        lo, hi = bounds
        lower, upper = RANGES[key]
        if (
            not lower <= lo <= hi
            or (upper is not None and hi > upper)
            or (key in ("angular_arcmin", "stroke_arcmin") and lo == 0)
            or (key == "oblique_deg" and hi == 90)
        ):
            raise ValueError("Unsupported feature range")


def features(model, row):
    check_model(model)
    if row.get("task") != model["task"]:
        return None
    result = []
    for key in model["keys"]:
        value = row.get(key)
        low, high = model["ranges"][key]
        if not finite(value) or not low <= value <= high:
            return None
        result.append(math.log(value) if key in model["log_transform"] else value)
    return np.array([result], dtype=np.float64)


def infer(model, row):
    x = features(model, row)
    if x is None:
        return None
    return float(expit(x[0] @ model["weights"] + model["intercept"]))


def graph(model):
    import onnx
    from onnx import TensorProto as T
    from onnx import helper as h
    from onnx import numpy_helper

    graph = h.make_graph(
        [
            h.make_node("MatMul", ["x", "weights"], ["sum"]),
            h.make_node("Add", ["sum", "bias"], ["logit"]),
            h.make_node("Sigmoid", ["logit"], ["p"]),
        ],
        "AgentReach-experimental-logistic-1",
        [h.make_tensor_value_info("x", T.DOUBLE, [None, len(model["keys"])])],
        [h.make_tensor_value_info("p", T.DOUBLE, [None, 1])],
        [
            numpy_helper.from_array(np.array(model["weights"])[:, None], "weights"),
            numpy_helper.from_array(np.array([model["intercept"]]), "bias"),
        ],
    )
    net = h.make_model(graph, opset_imports=[h.make_opsetid("", 17)], ir_version=9)
    h.set_model_props(
        net,
        {
            "validated": "false",
            "source": model["source"],
            "mode": "C",
            "model_card": model["model_card"],
            "dataset_sha256": model["dataset_sha256"],
        },
    )
    onnx.checker.check_model(net)
    return net.SerializeToString()


def export(frame, base):
    from .evaluate import evaluate

    keys = FEATURES["E"]
    result = evaluate(frame)
    if result["models"]["E"]["coverage"] != 1.0:
        raise ValueError("Require complete grouped evaluation before research export")
    obj = artifact(frame, keys, fit(frame, keys))
    check_model(obj)
    data = graph(obj)
    obj["onnx_sha256"] = hashlib.sha256(data).hexdigest()
    (base / "experimental-v1.onnx").write_bytes(data)
    write(base / "experimental-v1.json", obj)
    write(base / "evaluation.json", result)


def infer_onnx(base, row):
    import onnxruntime as ort

    model = json.loads((base / "experimental-v1.json").read_text(encoding="utf8"))
    x = features(model, row)
    if x is None:
        return None
    data = (base / "experimental-v1.onnx").read_bytes()
    if hashlib.sha256(data).hexdigest() != model["onnx_sha256"] or graph(model) != data:
        raise ValueError("Unexpected ONNX graph")
    session = ort.InferenceSession(data, providers=["CPUExecutionProvider"])
    return float(session.run(["p"], {"x": x})[0][0, 0])


if __name__ == "__main__":
    export(*inputs())
