# Research verification record

## Plan and decisions

- [x] Inspect the existing trial contracts, grouped folds, export adapters, tests, scientific limitations and validation gate.
- [x] Extend scoring and add an independent evaluation path.
- [x] Run adversarial checks and synthetic CLI regressions.
- [x] Complete the classroom protocol and record results.

## Verification · 2026-12-22

The test host used Windows x64, AMD Ryzen 7 7445HS, Python 3.10.6, NumPy 2.2.6, SciPy 1.15.3, pandas 2.3.3, scikit-learn 1.7.2 and Ruff 0.17.8. All data were software fixtures. The [research guide](../research/README.md) contains installation and execution commands.

| Scope | Evidence | Result |
| --- | --- | --- |
| Existing regression suite | `python -m unittest discover -s tests -q` before changes | 18 passed in 6.837 s |
| Independent test path | First test-first run of `test_holdout.py` | Failed with `ModuleNotFoundError` before implementation of `experiments.holdout` |
| Combined suite | [Existing suite](../research/tests/test_pipeline.py) and [new holdout tests](../research/tests/test_holdout.py) | 30 passed in 10.259 s |
| Formatting and static checks | `ruff check experiments tests` and `ruff format --check experiments tests` | Passed for all nine Python files |
| Environment | `pip check` and `pip install --no-index --dry-run -r requirements.lock` | Existing virtual environment satisfied all pins. Fresh installation and other operating systems require verification. |
| Training, cross-validation, ablation, paired trials and ONNX export | Five CLI stages with `--synthetic --out exports/validation` | All passed. Single wall times including startup were 3.520, 5.403, 4.013, 3.311 and 4.744 seconds in the listed order. |
| Independent holdout | `python -m experiments.holdout --synthetic --out exports/validation` and a second run with `--out exports/repeat` | Passed. The first timed CLI took 5.086 seconds including plotting. Both JSON files had the same SHA-256 digest. |

## Research requirement traceability

| Requirement | Implementation and check | Remaining gate |
| --- | --- | --- |
| Disjoint cohorts, untouched holdout | [components and folds](../research/experiments/data.py), [partition validation](../research/experiments/holdout.py), direct and transitive identity tests before feature filtering | Verify real consent, stable IDs and prospective test custody |
| A–F comparison and ablations | [Features](../research/experiments/train.py), [ablation](../research/experiments/ablation.py), development-only reference selection, F versus E | Prespecify the feature hypothesis for a human study |
| Accuracy, precision, recall, Brier, log loss, calibration and high confidence | [Metrics](../research/experiments/evaluate.py), adversarial shape, domain and empty-denominator tests | Evaluate calibration with adequate data |
| Coverage, out-of-range rejection and uncertainty | [Holdout](../research/experiments/holdout.py), [inference checks](../research/experiments/export_model.py), component resampling and zero-error fixtures | Marginal bounds miss novel combinations. Additional sites and larger independent cohorts are required. |
| Human study and release lock | [REC draft](EXPERIMENT_PROTOCOL.md), [model card](MODEL_CARD.md), invalid model and artifact tests | Institutional review, consent, prospective testing and explicit release decision remain open |

## Synthetic regression receipt

The independent CLI split six disconnected fixture cohorts into three development and three test cohorts. There were 72 development and 72 test rows. All models scored all 72 test rows, with 55 rows inside every training envelope. Development selected A from A–C. The test-set Brier values below are regression diagnostics on arbitrary synthetic labels.

| A | B | C | D | E | F |
| --- | --- | --- | --- | --- | --- |
| 0.250000 | 0.250059 | 0.250070 | 0.250425 | 0.246120 | 0.242639 |

For E versus A the 2,000 paired bootstrap draws gave a relative reduction interval of −1.33% to 5.30%. Three test cohorts yield a coarse conditional resampling distribution. Human accuracy and the proposed 20% target remain untested. The output is marked `SYNTHETIC_ENGINEERING_ONLY`, `mode=C` and `validated=false`.

- Development digest prefix `2f38666befcf1fc4`
- Test digest prefix `3702209dea148f06`
- Holdout JSON SHA-256 `3afa7b9c39a6e33014a4c734758f412ae0c827ebe7dc970edc7ab52a273855bd` on this host

### Tribunal · frozen holdout

**Advocate** · A separately reserved file allows a training-only reference choice and a direct comparison on unseen rooms, people and devices. STATUS: SETTLED

**Critic** · Row filtering can hide shared equipment. Selecting the lowest-error reference on the held-out rows biases the comparison. Tiny cohorts give unstable error intervals. STATUS: SETTLED

**Judge** · PROCEED WITH CONDITIONS. Require disjoint identifiers before feature filtering, keep trials paired in resampling, choose the baseline entirely in development and withhold inference when support is insufficient. Reuse the current scaler and estimator.

**Devil's Advocate** · A file split cannot prove that a study reserved its test cohort prospectively. Record partition hashes and label the human review gate explicitly. VERDICT HOLDS.

### Tribunal · additional model

**Advocate** · An interaction between stroke size and recorded detail can test whether their combined effect improves prediction beyond additive features. STATUS: SETTLED

**Critic** · Extra flexibility may overfit and offers no evidence of a physical response law. STATUS: SETTLED

**Judge** · PROCEED WITH CONDITIONS. Compare a fixed exploratory interaction in the separate evaluation path against E and a development-selected A–C baseline. Keep the export contract anchored to E and all human-facing prediction locked.

**Devil's Advocate** · A favorable synthetic run could be misread as validation. Preserve the synthetic origin and unvalidated flags on every result. VERDICT HOLDS.

Bench note. Single-chat simulated isolation, professional persona, read-only review of the research package, tests and protocol. Recruitment, physical data, allocation concealment and institutional approval require external verification.
