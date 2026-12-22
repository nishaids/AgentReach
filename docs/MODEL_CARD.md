# AgentReach experimental recognition model card

**Status** — Mode C, unvalidated. Mode D is locked. The repository includes software fixtures only. No consenting human observations, measured device-generalization results, deployment accuracy or clinical conclusions are available.

## Purpose and inputs

The research pipeline estimates the probability of one task-specific binary response for offline experiments. Model names A–F below identify feature sets. They are independent of application modes.

| Variant | Predictors |
| --- | --- |
| A | Source font size only, fitted typography baseline |
| B | Natural log of positive angular height and obliquity |
| C | B plus digital target contrast ratio |
| D | C plus camera-relative patch contrast, grating modulation and angular stroke width |
| E | D plus angular uncertainty half-width |
| F | E plus `log1p(stroke_arcmin) × detail` in the independent holdout experiment only |

Each fit uses StandardScaler fitted inside the training partition and logistic regression with C = 1, seed 913 and a 1,000-iteration convergence limit. E uses an uncertainty covariate. It does not integrate a measurement-error distribution or return calibrated confidence intervals. No model parameters are prescribed by hand.

F tests the hypothesis that the association between projected stroke size and recognition varies with relative grating modulation. Its single extra coefficient is learned from the development set. The log transform uses stroke width expressed numerically in arcminutes. F versus E provides a direct interaction ablation. This proposed association still requires testing with real observations. Only E supports experimental JSON and ONNX export.

## Provenance and evaluation

The [research guide](../research/README.md) specifies exact inputs and scripts. The evaluation records normalized data SHA-256, source, task, number of observations, seed, fold counts and feature sets. Trial-weighted scores include Brier score, log loss, accuracy at 0.5, absolute errors and a reliability diagram. Expected calibration error is the frequency-weighted absolute gap in ten equal-width bins. False high confidence is the proportion of incorrect trials among predicted probabilities at least 0.90, undefined when no predictions reach the threshold. Grouping and eligibility rules appear in the [protocol](EXPERIMENT_PROTOCOL.md).

The independent evaluation compares D, E and F with a development-selected reference among A–C. It also reports F against E. Precision and recall use correctness as the positive class. The comparison includes 95% percentile intervals for trial-weighted Brier scores and paired reductions using 2,000 resamples of connected test cohorts. These intervals condition on the selected reference and fitted models. They omit training-set variability, measurement error, selection uncertainty and multiplicity adjustment. A small number of independent rooms or devices makes them unstable. Thresholds for release require a separate approved study.

## Offline adapter

The export contains the E model with raw-unit minima and maxima, fitted coefficients, intercept and ordered feature names. The scaler is algebraically absorbed into the coefficients. JSON and ONNX are versioned together. Use `experiments.export_model.infer(model_dict, row_dict)` or `infer_onnx(export_directory, row_dict)`. The adapter expects the matching task and all seven E features in raw units. Unknown or out-of-range values return None. Incompatible metadata, missing bounds, invalid parameters and unexpected ONNX graphs raise an error. The ONNX graph alone lacks these input checks and expects a precomputed logarithm. Keep its JSON sidecar and use trusted local exports only. File consistency checks do not establish authenticity.

## Limitations and release gate

Feature bounds detect marginal extrapolation only. New feature combinations, fonts, scripts, tasks, projectors, devices, imaging settings and audience cohorts can invalidate the estimate even inside those bounds. Relative camera measurements entangle screen, optics, sensor and processing. Consent references, consistent pseudonyms, truthful source declaration and representative recruitment remain the operator's responsibility.

Any human-facing prediction requires separate approval, a prespecified independent test, uncertainty and coverage review, subgroup error analysis and a signed revision to this card. Neither fitting nor exporting promotes an artifact to validated status.
