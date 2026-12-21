import json
import tempfile
import unittest
from pathlib import Path

from experiments.ablation import ablate
from experiments.compare_interventions import compare
from experiments.data import COLUMNS, GROUPS, folds, synthetic, validate
from experiments.evaluate import evaluate, metrics
from experiments.export_model import artifact, export, infer, infer_onnx
from experiments.train import FEATURES, fit, matrix


class TrialTests(unittest.TestCase):
    def setUp(self):
        self.frame = synthetic()

    def test_validation(self):
        self.assertEqual(list(self.frame), COLUMNS)
        for key, value in [
            ("schemaVersion", "2"),
            ("correct", "2"),
            ("trial_id", ""),
            ("consent_ref", ""),
            ("font_pt", "nan"),
            ("contrast", "1.4"),
            ("oblique_deg", "90"),
            ("participant_id", "a b"),
        ]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate(self.frame.assign(**{key: value}), synthetic=True)
        with self.assertRaises(ValueError):
            validate(self.frame, synthetic=False)
        with self.assertRaises(ValueError):
            validate(self.frame.assign(trial_id="same"), synthetic=True)

    def test_folds(self):
        seen = []
        for train, test in folds(self.frame):
            for column in GROUPS:
                self.assertFalse(set(train[column]) & set(test[column]))
            seen += list(test.index)
        self.assertEqual(sorted(seen), list(self.frame.index))
        self.frame.loc[self.frame.index[::2], "device_id"] = "shared"
        with self.assertRaises(ValueError):
            list(folds(self.frame))

    def test_metrics(self):
        m = metrics([1, 0, 1, 0], [0.25, 0.75, 0.5, 1.0])
        self.assertAlmostEqual(m["brier"], (0.75**2 * 2 + 0.5**2 + 1) / 4)
        self.assertAlmostEqual(m["false_high_confidence"], 1.0)
        self.assertAlmostEqual(m["ece"], 0.75)
        self.assertIsNone(metrics([0, 1], [0.3, 0.6])["false_high_confidence"])

    def test_evaluation(self):
        missing = self.frame.copy()
        missing.loc[1, "detail"] = float("nan")
        result = evaluate(missing)
        self.assertEqual(set(result["models"]), set("ABCDE"))
        for name, score in result["models"].items():
            expected = len(missing) - int(name in "DE")
            self.assertEqual(score["n"], expected)
            self.assertEqual(score["coverage"], expected / len(missing))
        self.assertFalse(result["validated"])
        self.assertEqual(len(ablate(self.frame)["models"]), len(FEATURES["E"]) + 1)
        json.dumps(result, allow_nan=False)

    def test_pairing(self):
        self.assertEqual(compare(self.frame)["pairs"], len(self.frame) // 2)
        for field, value in [
            ("device_id", "changed"),
            ("participant_id", "changed"),
            ("phase", "after"),
        ]:
            dirty = self.frame.copy()
            dirty.loc[0, field] = value
            with self.assertRaises(ValueError):
                compare(dirty)

    def test_export(self):
        data = self.frame
        keys = FEATURES["E"]
        model = fit(data, keys)
        obj = artifact(data, keys, model)
        self.assertFalse(obj["validated"])
        row = data.iloc[0].to_dict()
        expected = model.predict_proba(matrix(data, keys))[0, 1]
        self.assertAlmostEqual(infer(obj, row), expected)
        self.assertIsNone(infer(obj, {**row, "angular_arcmin": 1e6}))
        self.assertIsNone(infer(obj, {**row, "task": "different"}))
        self.assertIsNone(infer(obj, {**row, "contrast": None}))
        with self.assertRaises(ValueError):
            infer({**obj, "validated": True}, row)
        with tempfile.TemporaryDirectory() as base:
            export(data, Path(base))
            self.assertAlmostEqual(infer_onnx(Path(base), row), expected, places=5)
            self.assertIsNone(infer_onnx(Path(base), {**row, "angular_arcmin": 0}))

    def test_ablation_keeps_connecting_trials_before_feature_filter(self):
        # A single trial per venue shares a common device. Removing these
        # rows before splitting would incorrectly create six cohorts.
        df = self.frame.copy()
        df.loc[::24, "device_id"] = "shared"
        df.loc[::24, "detail"] = float("nan")
        with self.assertRaisesRegex(ValueError, "disconnected"):
            ablate(df)

    def test_ablations_use_matched_support(self):
        df = self.frame.copy()
        df.loc[0, "detail"] = float("nan")
        result = ablate(df)
        self.assertEqual(result["excluded_rows"], 1)
        self.assertEqual(result["n"], len(df))
        for model in result["models"].values():
            self.assertEqual(model["n"], len(df) - 1)
            self.assertEqual(
                model["n"], model["in_range"]["n"] + model["outside_train_ranges"]
            )

    def test_paired_trial_cannot_bridge_training_partitions(self):
        df = self.frame.copy()
        df.loc[1, "device_id"] = "different"
        with self.assertRaisesRegex(ValueError, "pair"):
            validate(df, synthetic=True)
        with self.assertRaisesRegex(ValueError, "pair"):
            validate(self.frame.iloc[1:], synthetic=True)

    def test_evaluate_uses_row_positions(self):
        df = self.frame.iloc[::-1].copy()
        df.index = range(100, 100 + len(df))
        self.assertEqual(evaluate(df)["matched_n"], len(df))

    def test_metrics_reject_invalid_labels_and_shapes(self):
        for actual, pred in [
            ([0.5, 1], [0.1, 0.7]),
            ([1, 0], [0.5]),
            ([1, 0], [[0.5], [0.8]]),
            ([1, 0], [0.5, float("nan")]),
            ([2], [0.1]),
            ([], []),
        ]:
            with self.subTest(y=actual, p=pred), self.assertRaises(ValueError):
                metrics(actual, pred)

    def test_invalid_model_fails_closed(self):
        keys = FEATURES["E"]
        obj = artifact(self.frame, keys, fit(self.frame, keys))
        row = self.frame.iloc[0].to_dict()
        for change in [
            {"weights": [float("nan")] * len(keys)},
            {"weights": [1.0]},
            {"ranges": {}},
            {"intercept": float("inf")},
            {"source": "production"},
            {"schemaVersion": True},
        ]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                infer({**obj, **change}, row)
        self.assertIsNone(infer(obj, {**row, "oblique_deg": False}))

    def test_export_refuses_partial_or_tampered_model(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            partial = self.frame.copy()
            partial.loc[0, "detail"] = float("nan")
            with self.assertRaisesRegex(ValueError, "complete"):
                export(partial, base)
            self.assertFalse(list(base.iterdir()))
            export(self.frame, base)
            net = base / "experimental-v1.onnx"
            net.write_bytes(net.read_bytes() + b"bad")
            with self.assertRaisesRegex(ValueError, "graph"):
                infer_onnx(base, self.frame.iloc[0].to_dict())

    def test_identifiers_must_be_text_to_avoid_split_aliases(self):
        dirty = self.frame.copy()
        # A CSV string and a Python integer could otherwise name the same
        # person with two distinct identities at split time.
        dirty.loc[0:7, "participant_id"] = 1
        with self.assertRaisesRegex(ValueError, "participant_id"):
            validate(dirty, synthetic=True)

    def test_single_only_csv_and_missing_values(self):
        from unittest.mock import patch

        from experiments.data import inputs

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / "fixture.csv"
            row = self.frame.iloc[:1].copy()
            row.loc[0, ["trial_id", "phase", "pair_id", "contrast"]] = [
                "unit_test",
                "single",
                "",
                None,
            ]
            row.to_csv(path, index=False)
            with patch("sys.argv", ["test", "--collected", str(path), "--out", tmp]):
                df, base = inputs()
                self.assertTrue(df.contrast.isna().all())
                self.assertEqual(base.parent.name, "collected")
                self.assertEqual(compare(df)["status"], "INSUFFICIENT_INFORMATION")
                self.frame.to_csv(path, index=False)
                with self.assertRaisesRegex(ValueError, "mix"):
                    inputs()
                path.write_text("invalid")
                with self.assertRaisesRegex(ValueError, "header"):
                    inputs()

    def test_no_usable_training_split(self):
        frame = self.frame.assign(correct=1)
        result = evaluate(frame)
        self.assertEqual(result["matched_n"], 0)
        self.assertEqual(result["models"]["E"]["status"], "INSUFFICIENT_INFORMATION")
        self.assertNotIn("matched_brier", result)

    def test_ood_counts_and_training_only_standardization(self):
        import numpy as np

        from experiments.data import folds

        keys = FEATURES["E"]
        df = self.frame.copy()
        df.loc[0, "angular_arcmin"] = 200
        outcome = evaluate(df)["models"]["E"]
        self.assertGreaterEqual(outcome["outside_train_ranges"], 1)
        for a, b in folds(df):
            if 0 in b.index:
                model = fit(a, keys)
                np.testing.assert_allclose(model[0].mean_, matrix(a, keys).mean(axis=0))
                self.assertLess(max(a.angular_arcmin), 200)

    def test_invalid_numeric_artifact_input(self):
        obj = artifact(self.frame, FEATURES["E"], fit(self.frame, FEATURES["E"]))
        row = self.frame.iloc[0].to_dict()
        self.assertIsNone(infer(obj, {**row, "angular_arcmin": 10**500}))
        with self.assertRaises(ValueError):
            infer({**obj, "dataset_sha256": "g" * 64}, row)
