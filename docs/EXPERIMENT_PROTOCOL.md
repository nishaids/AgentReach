# Rajalakshmi Engineering College · proposed classroom recognition study

**Stage** — Proposed study only. No participants have been recruited by this code and no approval is represented.

## Before a classroom session

The investigator should submit the protocol, information sheet, consent form, withdrawal process, target sets, risk assessment and retention schedule for the college's applicable ethics, privacy and room-use approvals. Record the approved version, date, review contacts, permitted recruitment channels and who may access each file. Any change in materials, recruitment, camera use or purpose requires a review of the approved scope before collection resumes.

Use an independent coordinator for enrollment. Restrict enrollment to volunteers aged 18 or over who can read the study script and consent in a language they understand. Invite students outside assessed activities. Keep participation and individual scores private from graders. Make participation, skipping an item and withdrawal voluntary, with equivalent access to course materials regardless of choice.

**Consent briefing draft** · “We are testing how slide design and seating affect how easily projected labels can be read. We will record your responses, their timing, a coded seat and display measurements. We aim the camera at the calibration target. You may skip questions or stop at any time. Your grades and access to college services are independent of your choice.” The approved form must also specify the named investigator and complaints contact, possible discomfort, time commitment, reimbursement if any, precise retention and withdrawal dates, who receives aggregate results and how to request deletion. Give the volunteer a copy and a private withdrawal code.

Assign a custodian to store signed records and the link from withdrawal code to participant ID separately under restricted access. The analyst receives a pseudonymous trial table. Keep room configuration and instrument checks in a restricted session log. Use encrypted institutional storage with access logging, an approved deletion date for each class of record and an expiry schedule for backups. Log a withdrawal, remove the linked trials and derived records during the agreed window, and regenerate affected estimates. Stop if consent cannot be confirmed, a bystander enters the camera frame, a volunteer reports discomfort or a privacy incident occurs.

## Questions and decisions

Study whether controlled camera features improve held-out recognition estimates over typography and viewing geometry. Separately investigate whether a selected corrective change improves recognition at comparable effort. The proposed 20% relative reduction in Brier error is a research target. Prespecify the reference model, sample size, acceptable absolute calibration error, coverage, subgroup thresholds, stopping rules and exclusion criteria before collecting data. Reserve independent confirmatory cohorts before exploring results.

Use a development pilot to estimate response rates, missing camera readings, repeated-trial dependence and variability between rooms. Simulate the proposed clustered design across plausible parameter ranges with the study statistician. Fix the number of independent cohorts, participants per cohort, trials, review schedule and precision or power criterion before opening the independent data. Three cohorts are the software minimum for grouped development folds. Statistical adequacy needs a study-specific justification. If the campus cannot provide distinct test equipment or a sufficient number of rooms, report feasibility and pursue an approved external validation site.

## Suggested session run sheet

| Step | Coordinator or technician action | Record |
| --- | --- | --- |
| Room preparation | Measure the active screen, seating, eye height, distance and offset. Select front, middle, rear and side positions with clear, comfortable access. Lock the slide aspect ratio and projector configuration. | Coded room, seat, display, lighting and device conditions |
| Calibration | From each test position, collect three independent AR1 bursts with the screen in view. Recheck focus, exposure and marker placement after movement. Archive summary metrics and quality failures. | Relative contrast, detail, variability and exclusion reason |
| Familiarization | Confirm consent privately. Present unscored practice items in the selected script. Demonstrate how to skip or stop. | Consent reference and task code |
| Scored trials | Randomize target sets and seating order within the approved schedule. Display a non-sensitive four-character label or short number under one fixed task definition. Use an offline response form with a timeout, breaks between blocks and no feedback during scoring. | Exact-match correctness and response time from confirmed onset |
| Design intervention | Counterbalance original and corrected conditions across participants using equivalent, disjoint target sets. Keep device, seat, exposure and display fixed for each pair. Log actual intervention and order outside the analysis CSV. | Pair ID, design condition, confounds and implementation effort |
| Closeout | Debrief, give withdrawal instructions, review skipped records and purge temporary captures. Reconcile record counts with the custodian. | Counts, failures, deviations and deletion log |

Freeze the exact target alphabet, case and normalization rules, presentation time and timeout during development. Keep practice, skipped, invalid and withdrawal rows out of the binary outcome file. Prespecify the treatment of timeouts and retain the separate exclusion counts. Use an equivalent-item pool disjoint across development and test sessions to assess content generalization. A before label denotes the baseline design and an after label denotes the intervention design, even when their order is counterbalanced.

## Collection

1. Obtain institutional ethics and privacy review before recruitment. Restrict this draft to consenting adults. Explain purpose, retention, withdrawal and deletion. Keep consent records and reidentification keys separate from analysis files. Record only an opaque consent reference. Remove withdrawn rows and retire affected exports.
2. Reserve separate development and holdout cohorts with distinct rooms, participants and physical devices. Use multiple device types, displays, distances and lighting conditions across cohorts. Stable pseudonyms must follow the same person, room or phone across sessions. Never rename reused equipment to force a split. Reusing one phone across every venue can make the dataset unevaluable.
3. Randomize target order, location, text size, stroke width and contrast within each task. Keep a private prespecified trial schedule with the randomization seed and target key. Record correctness and optional reaction time from stimulus onset. Use a separate file for each script and task definition. Do not infer correctness from camera quality.
4. Capture a reference target at each relevant seat. Record display configuration, actual screen dimensions, exposure settings, repeated-camera variability and quality failures in a separate session record. Use a consistent uncertainty method. Keep missing measurements empty, including rejected captures. Avoid collecting faces and retain no unnecessary images.
5. For paired interventions, predefine the changed factor, keep participant, venue, task and device fixed, and record matched before and after rows. Counterbalance conditions or use equivalent target sets to assess practice effects. Track implementation effort, elapsed time and any uncontrolled changes separately. The paired script provides descriptive changes only.

## Evaluation rules

Use the [v1 CSV and commands](../research/README.md). Connect trials sharing any participant, venue or device, including indirect links. Partition entire components using GroupKFold with three to five folds. Form groups before feature filtering. Do not fit scalers on held-out data. Report unscored rows and hold folds with single-class training or empty test partitions as insufficient. Each leave-one-feature-out variant uses the full E complete-case cohort, including the same training and test eligibility.

Compare Brier error on matched predictions with calibration, false high confidence, coverage and in-range performance alongside it. Review repeated-measure variability, consent exclusions, cohort imbalance, condition-specific errors and sensitivity to missing data. Confirmatory inference needs sufficient independent groups and a prespecified clustered uncertainty analysis. Trial-level estimates alone cannot establish population accuracy or causality. The [model card](MODEL_CARD.md) records the deployment gate.

### Proposed analysis to preregister

1. Choose the A–C reference by the lowest matched out-of-fold Brier score in development. Use alphabetical tie-breaking and freeze the reference, code revision, trial eligibility and analysis configuration before the custodian opens the held-out file.
2. Compare E against that reference on matched test predictions. Use the shared in-range subset as a prespecified sensitivity analysis. The primary relative reduction is 100 times the difference between baseline and E Brier scores divided by baseline Brier score. Zero reference error leaves this percentage undefined.
3. Report precision, recall, accuracy, log loss, calibration bins and error, support counts, false high confidence, feature exclusions, interval estimates and coverage for each candidate. D versus the reference and F versus E are exploratory comparisons. Use complete-case E ablation during development. Document any multiplicity adjustment before making inferential claims.
4. Use the paired connected-component bootstrap from the [holdout command](../research/README.md#independent-holdout-evaluation) as an uncertainty diagnostic. This conditions on the fitted models. Review clustering, interval stability and training variability with a statistician. A 20% point estimate alone cannot establish the target. Prespecify the required lower bound and minimum support before testing.
5. Release only authorized aggregates with disclosure review for small cells. Record the exact denominators and failure rates. Keep recognition disabled pending independent replication, review of error across conditions, and explicit release approval.
