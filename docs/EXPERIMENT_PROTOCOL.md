# Recognition study protocol draft

**Stage** — Proposed study only. No participants have been recruited by this code and no approval is represented.

## Questions and decisions

Study whether controlled camera features improve held-out recognition estimates over typography and viewing geometry. Separately investigate whether a selected corrective change improves recognition at comparable effort. The proposed 20% relative reduction in Brier error is a research target. Prespecify the reference model, sample size, acceptable absolute calibration error, coverage, subgroup thresholds, stopping rules and exclusion criteria before collecting data. Reserve independent confirmatory cohorts before exploring results.

## Collection

1. Obtain institutional ethics and privacy review before recruitment. Restrict this draft to consenting adults. Explain purpose, retention, withdrawal and deletion. Keep consent records and reidentification keys separate from analysis files. Record only an opaque consent reference. Remove withdrawn rows and retire affected exports.
2. Recruit at least three disconnected cohorts with distinct rooms, participants and physical devices. Use multiple device types, displays, distances and lighting conditions across cohorts. Stable pseudonyms must follow the same person, room or phone across sessions. Never rename reused equipment to force a split. Reusing one phone across every venue can intentionally make the dataset unevaluable.
3. Randomize target order, location, text size, stroke width and contrast within each task. Keep a private prespecified trial schedule with the randomization seed and target key. Record correctness and optional reaction time from stimulus onset. Use a separate file for each script and task definition. Do not infer correctness from camera quality.
4. Capture a reference target at each relevant seat. Record display configuration, actual screen dimensions, exposure settings, repeated-camera variability and quality failures in a separate session record. Use a consistent uncertainty method. Keep missing measurements empty, including rejected captures. Avoid collecting faces and retain no unnecessary images.
5. For paired interventions, predefine the changed factor, keep participant, venue, task and device fixed, and record matched before and after rows. Counterbalance conditions or use equivalent target sets to assess practice effects. Track implementation effort, elapsed time and any uncontrolled changes separately. The paired script provides descriptive changes only.

## Evaluation rules

Use the [v1 CSV and commands](../research/README.md). Connect trials sharing any participant, venue or device, including indirect links. Partition entire components using GroupKFold with three to five folds. Form groups before feature filtering. Do not fit scalers on held-out data. Report unscored rows and hold folds with single-class training or empty test partitions as insufficient. Each leave-one-feature-out variant uses the full E complete-case cohort, including the same training and test eligibility.

Compare Brier error on matched predictions with calibration, false high confidence, coverage and in-range performance alongside it. Review repeated-measure variability, consent exclusions, cohort imbalance, condition-specific errors and sensitivity to missing data. Confirmatory inference needs sufficient independent groups and a prespecified clustered uncertainty analysis. Trial-level estimates alone cannot establish population accuracy or causality. The [model card](MODEL_CARD.md) records the deployment gate.
