import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd

from experiments.data import GROUPS, components, synthetic
from experiments.evaluate import metrics
from experiments.holdout import compare_holdout, main, paired_bootstrap


class HoldoutTests(unittest.TestCase):
    def setUp(self):
        frame = synthetic()
        self.train, self.test = frame.iloc[:72].copy(), frame.iloc[72:].copy()

    def test_collected_cli_with_disjoint_artificial_csvs(self):
        # Exercise the operator-declared input branch with ephemeral unit fixtures.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            files = []
            for phase, frame in [("development", self.train), ("holdout", self.test)]:
                path = root / (phase + ".csv")
                frame.assign(trial_id="TEST_" + frame.trial_id).to_csv(
                    path, index=False
                )
                files.append(str(path))
            with (
                patch("sys.argv", ["test", "--collected", *files, "--out", tmp]),
                patch("experiments.holdout.plot"),
            ):
                main()
            (result_file,) = root.glob("collected/*/holdout.json")
            result = json.loads(result_file.read_text(encoding="utf-8"))
            self.assertEqual(result["matched_n"], len(self.test))
            self.assertFalse(result["validated"])
            self.assertEqual(result["source"], "USER_DECLARED_COLLECTED")

    def test_zero_reference_replicate_withholds_relative_interval(self):
        errors = {"A": np.array([0.0, 0.0, 1.0]), "B": np.array([0.25, 0.25, 0.25])}
        result = paired_bootstrap(errors, np.arange(3), {"B_vs_A": ("B", "A")})
        contrast = result["contrasts"]["B_vs_A"]
        self.assertAlmostEqual(contrast["relative_brier_reduction_pct"], 25)
        self.assertIsNone(contrast["relative_brier_reduction_pct_interval"])
        self.assertIsNotNone(contrast["brier_reduction_interval"])

    def test_component_bootstrap_honours_unequal_cluster_sizes(self):
        # Within each unit the losses cancel in pairs, so no full-unit
        # resample can report a gain. Resampling trials would break this.
        group = np.array([0, 0, 1, 1, 1, 1, 2, 2])
        loss = np.tile([0.0, 1.0], 4)
        result = paired_bootstrap(
            {"A": loss, "B": 1 - loss}, group, {"B_vs_A": ("B", "A")}
        )
        self.assertEqual(
            result["contrasts"]["B_vs_A"]["brier_reduction_interval"], [0, 0]
        )
        # Unequal groups are weighted by trial count in the reported estimate.
        result = paired_bootstrap({"A": (group == 1).astype(float)}, group, {})
        self.assertEqual(result["matched_brier"]["A"], 0.5)

    def test_precision_recall(self):
        score = metrics([0, 1, 1, 0], [0.7, 0.5, 0.1, 0.9])
        self.assertAlmostEqual(score["precision"], 1 / 3)
        self.assertAlmostEqual(score["recall"], 1 / 2)
        self.assertIsNone(metrics([0, 1], [0.1, 0.2])["precision"])
        self.assertIsNone(metrics([0, 0], [0.1, 0.8])["recall"])

    def test_bridge_connects_all_three_domains(self):
        records = pd.DataFrame(
            [
                ["p1", "v1", "d1"],
                ["p1", "v2", "d2"],
                ["p2", "v2", "d3"],
                ["p3", "v3", "d3"],
                ["p4", "v4", "d4"],
            ],
            columns=GROUPS,
        )
        groups = components(records)
        self.assertEqual(len(set(groups[:4])), 1)
        self.assertNotEqual(groups[3], groups[4])

    def test_reject_cross_partition_identity_before_filtering(self):
        for column in [*GROUPS, "trial_id", "pair_id", "consent_ref"]:
            bad = self.test.copy()
            bad.loc[bad.index[:2], column] = self.train[column].values[:2]
            bad.loc[bad.index[:2], "detail"] = np.nan
            with self.subTest(column=column), self.assertRaises(ValueError):
                compare_holdout(self.train, bad)

    def test_reject_wrong_task_or_origin(self):
        with self.assertRaises(ValueError):
            compare_holdout(self.train, self.test.assign(task="other"))
        self.test.attrs["origin"] = "USER_DECLARED_COLLECTED"
        with self.assertRaises(ValueError):
            compare_holdout(self.train, self.test)

    def test_reproducible_private_holdout(self):
        one = compare_holdout(self.train, self.test)
        self.assertEqual(one, compare_holdout(self.train, self.test))
        self.assertFalse(one["validated"])
        self.assertEqual(one["mode"], "C")
        self.assertEqual(one["source"], "SYNTHETIC_ENGINEERING_ONLY")
        self.assertEqual(one["matched_n"], 72)
        self.assertEqual(set(one["models"]), set("ABCDEF"))
        self.assertEqual(one["comparison"]["groups"], 3)
        self.assertIn("F_vs_E", one["comparison"]["contrasts"])
        serialized = json.dumps(one, allow_nan=False)
        self.assertNotIn(self.test.trial_id.iloc[0], serialized)
        self.assertNotIn(self.train.participant_id.iloc[0], serialized)

    def test_reference_fixed_before_test_outcomes(self):
        one = compare_holdout(self.train, self.test)
        two = compare_holdout(self.train, self.test.assign(correct=0))
        self.assertEqual(one["selection"], two["selection"])
        self.assertNotEqual(one["dataset_sha256"], two["dataset_sha256"])

    def test_missing_and_outside_training_envelope(self):
        self.test.loc[self.test.index[0], "angular_arcmin"] = 5000
        self.test.loc[self.test.index[1], "contrast"] = np.nan
        result = compare_holdout(self.train, self.test)
        self.assertEqual(result["matched_n"], 71)
        self.assertEqual(result["models"]["A"]["n"], 72)
        self.assertEqual(result["models"]["F"]["n"], 71)
        self.assertGreater(result["models"]["F"]["outside_train_ranges"], 0)
        self.assertLess(result["matched_in_range_n"], result["matched_n"])

    def test_insufficient_paired_rows_or_training(self):
        result = compare_holdout(self.train, self.test.assign(detail=np.nan))
        self.assertEqual(result["matched_n"], 0)
        self.assertIsNone(result["comparison"])
        self.assertEqual(result["models"]["E"]["coverage"], 0.0)
        with self.assertRaises(ValueError):
            compare_holdout(self.train.assign(correct=0), self.test)

    def test_bootstrap_resamples_whole_groups_and_pairs(self):
        errors = {
            "A": np.array([0.5, 0.5, 0.5, 0.5]),
            "B": np.array([0.25, 0.25, 0.25, 0.25]),
        }
        pairs = {"B_vs_A": ("B", "A")}
        result = paired_bootstrap(errors, np.array([0, 0, 1, 2]), pairs)
        self.assertEqual(result["groups"], 3)
        self.assertEqual(
            result["contrasts"]["B_vs_A"]["brier_reduction_interval"], [0.25, 0.25]
        )
        self.assertEqual(
            result["contrasts"]["B_vs_A"]["relative_brier_reduction_pct"], 50
        )
        zero = paired_bootstrap(
            {**errors, "A": np.zeros(4)}, np.array([1, 2, 1, 2]), pairs
        )
        self.assertIsNone(zero["contrasts"]["B_vs_A"]["relative_brier_reduction_pct"])
        self.assertIsNone(zero["contrasts"]["B_vs_A"]["brier_reduction_interval"])
