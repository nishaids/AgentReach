# Offline recognition experiments

Mode C is experimental. Human recognition remains unvalidated. The supplied trials exercise software branches with arbitrary synthetic outcomes. Never present their scores as human evidence.

## Run from PowerShell

Start in the repository root. The tested environment uses Python 3.10.6 on Windows x64. Skip environment creation if the local environment is already ready.

```powershell
Set-Location research
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt ruff==0.17.8
.venv/Scripts/python.exe -m pip check
.venv/Scripts/python.exe -m unittest discover -s tests -v
.venv/Scripts/ruff.exe check experiments tests
.venv/Scripts/ruff.exe format --check experiments tests
foreach ($stage in 'train','evaluate','ablation','compare_interventions','export_model') {
  .venv/Scripts/python.exe -m "experiments.$stage" --synthetic
  if ($LASTEXITCODE) { throw "$stage failed" }
}
```

Each stage runs independently. The output directory is `exports/synthetic/<first 16 characters of normalized dataset SHA-256>/`. The fixture is generated in memory by `experiments.data.synthetic()` with seed 913. Replace `--synthetic` with `--collected datasets/collected/trials.csv` for approved observations only. Collected outputs go under `exports/collected`. Choose a different directory using `--out` to preserve previous runs of the same dataset. Keep exports, observations, and consent records outside version control.

## V1 CSV

Save UTF-8 with this exact header. Do not include names, raw device identifiers, contact details, images or free text.

```csv
schemaVersion,trial_id,participant_id,venue_id,device_id,consent_ref,task,font_pt,angular_arcmin,source_ratio,contrast,detail,stroke_arcmin,oblique_deg,uncertainty_arcmin,correct,reaction_ms,pair_id,phase
```

- Use version 1. IDs, task and consent references are opaque ASCII alphanumeric strings with hyphens or underscores, 1–80 characters each. Preserve stable IDs across repeats, venues and sessions. Unique trial IDs beginning with `SYN_` are reserved for fixtures. The consent reference links to a separately controlled record. The program cannot verify consent.
- Analyze one recognition task per file. Provide 0 or 1 for correctness. Leave unknown numeric features blank. Zero means an actual zero only where physically supported.
- Use positive source font size in points, angular capital and stroke dimensions in arcminutes, off-axis obliquity in degrees from zero up to but excluding 90, and positive reaction latency in milliseconds. `uncertainty_arcmin` is a nonnegative angular half-width using a fixed study method.
- Use source contrast ratio from 1 to 21 and AR1 relative patch contrast and grating modulation from 0 to 1. Do not substitute global page range for target contrast. Exclude failed captures from measurement-derived inputs.
- Set phase to `single` and leave the pair ID empty, or provide exactly one `before` and one `after` row per pair with matching participant, venue, device and task.

## Interpretation

| Stage | Output | Purpose |
| --- | --- | --- |
| train | training.json | Full-data exploratory fit on complete E rows. No performance estimate. |
| evaluate | evaluation.json, calibration.png | Grouped held-out baseline comparison, calibration bins and range checks. |
| ablation | ablation.json | Hold the split and complete E rows fixed while dropping one feature per variant. |
| compare_interventions | interventions.json | Paired descriptive changes, weighted equally by trial and by participant for correctness. |
| export_model | experimental-v1.json, experimental-v1.onnx, evaluation.json | Research adapter after full E out-of-fold prediction coverage. This excludes missing predictors and failed fits. It does not certify calibration or out-of-domain behavior. |

Group splits use all trials before feature filtering. The out-of-fold summary includes extrapolations for error analysis. Compare `in_range` and `in_range_coverage` to see performance after withholding rows outside the training feature envelope. `matched_brier` uses only the intersection of rows scored by every variant. Relative reductions for D and E use the smallest matched A–C error as a descriptive reference, with a null result at zero baseline error. Choosing the best baseline on the same folds is exploratory. Confirmatory testing requires independently reserved cohorts.

See the [protocol](../docs/EXPERIMENT_PROTOCOL.md) and [model card](../docs/MODEL_CARD.md).
