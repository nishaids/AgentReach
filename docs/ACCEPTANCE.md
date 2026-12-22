# Release decision · 0.2.0-dev

The acceptance target is 100. The current engineering assessment is **59/100**. This rubric measures evidence and remaining work. It has no interpretation as the probability of readability, reliability or release success.

## Fresh tribunal

**Advocate — SETTLED.** A locally imported PowerPoint now survives a real edit, independent verification, offline export and native reopening. Occupied seats, locks and reversible edits materially improve the workflow. The original archive and unsupported objects are retained. A failed relay or unavailable model does not prevent the workflow.

**Critic — SETTLED.** A deck with two explicit labels exercises a narrow subset. Inherited styles, a complex table or a diagram can be invisible to the measured denominator. A browser substitution font can pass canvas checks and wrap elsewhere. Device observations, real identity operations, model availability and human judgments remain unverified. A favorable local benchmark gives little information about fleet behavior.

**Judge — PROCEED WITH CONDITIONS** for local engineering trials only. Hold public production release and scientific claims. The cheapest decisive next check is a rights-cleared corpus with real masters, mixed runs, imported charts, missing fonts and multilingual text. Compare before and after renders in two native presentation applications. Count unsafe changes, refusals, unknown elements, substitutions and silent loss separately. Any loss of source content blocks release.

**Devil’s Advocate — VERDICT HOLDS.** Limiting the advertised scope to simple boxes would reduce exposure but leaves legibility claims and physical validation unresolved. Even a fully preserved file cannot establish an improvement in human recognition.

## Score and evidence

All paths are relative to the repository. The web totals are shared across categories. Benchmark data are [reported separately](PERFORMANCE.md). Unmeasured outcomes earn no validation credit.

| Category | Score | Source and verified evidence | Remaining risk and corrective action | Status |
| --- | ---: | --- | --- | --- |
| Technical architecture | 7/10 | apps/web/src/ingest.ts, apps/web/src/pipeline.worker.ts, apps/web/src/useAudience.ts, apps/web/src/verify.ts. Local processing and worker cancellation paths exist. Offline import and reload passed in Chromium. | Browser DOM, package recompression and rendering still use the main thread. Profile worst-case files and move heavy work off that thread. | Partial |
| Core functionality | 6/10 | apps/web/src/presentation.ts, apps/web/src/archive.ts, apps/web/src/OCR.tsx, apps/web/tests/upgrade.spec.ts, scripts/check-powerpoint.ps1. Two native slides re-opened at 15 pt for 70 seats and 15.5 pt for 80. English OCR recovered 2026 offline. | Single-run changes only. Validate mixed languages, reflow, inaccessible fonts, tables, native graphs, notes, animation, equations and multi-run preservation on diverse files. | Supported subset passes |
| Whole-audience optimisation | 7/10 | apps/web/src/audience.ts, apps/web/src/pipeline.ts, apps/web/src/SeatView.tsx, apps/web/tests/upgrade.test.ts. A 500-position mathematical check passed. In the fixture, 42/80 rose to 80/80 with three alternatives. Median coverage time was 4.6 ms. | Estimates assume a 16∶9 plane and 0.70 em. Model obstructions beyond manual flags, stroke visibility, uncertainty, display boundaries and realistic venue costs. | Partial |
| Scientific validity and research | 6/10 | research/experiments/data.py, research/experiments/holdout.py, research/tests/test_holdout.py, apps/android/app/src/main/java/dev/agentreach/Verification.kt. 30 Python research tests and 18 Android JVM tests passed. Independent synthetic split was 72/72. | Zero human validation evidence. Obtain approvals, repeat on real hardware and conduct a preregistered disjoint study. Keep recognition disabled. | Validation blocked |
| RAG, CAG, MAG and MAS | 4/10 | apps/web/src/guidance.ts, apps/web/src/AudiencePanel.tsx, apps/web/src/pipeline.ts, apps/web/tests/upgrade.test.ts. Four cited records, conditional routing, opt-in restore/delete and prefix clone contract tested. Result reuse median 9.9 ms. | Only lexical retrieval and a browser model adapter. A test double cannot prove live model reuse. Missing semantic evaluation, complete memory history, isolated agent permissions, real generation ablations and token accounting. Verify on a supported local model and compare with the deterministic baseline. | Gate open |
| Performance and scalability | 5/10 | apps/web/tests/benchmark.mjs, backend/benchmark.py, core/rust/scripts/bridge-benchmark.mjs. 25 browser cycles completed. P95 import 910.233 ms. Shared SQL quota run 52.35 requests/s with P99 934.382 ms. | Tiny warm fixture, local SQLite and no Android timings or 100,000-client test. Profile large decks, native camera and PostgreSQL before authorized distributed trials. | Local only |
| Security and privacy | 6/10 | apps/web/serve.mjs, backend/app/identity.py, backend/app/limits.py, backend/tests/test_hardening.py, scripts/scan_credentials.py. Static boundary checks and 19 backend tests passed. npm audit reported zero findings. | No full independent security assessment, historical scan, deployed identity test, complete mobile dependency assessment or recovery drill. Close the [defensive review](OPERATIONS.md) before release. | Gate open |
| UI/UX and accessibility | 7/10 | apps/web/src/Library.tsx, apps/web/src/AudiencePanel.tsx, apps/web/src/audience.css, apps/web/tests/visual.spec.ts, apps/web/tests/workflow.spec.ts. Chromium viewport sweep, keyboard checks, existing axe audit and 390/1440 audience layout checks passed. | Check the full audience path with assistive technology, touch devices and multiple browser engines. Obtain real presenter usability feedback. | Partial |
| Maintainability and testing | 7/10 | apps/web/tests/upgrade.spec.ts, apps/web/tests/upgrade.test.ts, apps/android/app/src/test/java/dev/agentreach/VerificationTest.kt, backend/tests/test_migrations.py, research/tests/test_holdout.py. Web 35 unit and 11 browser tests, Rust eight and WASM parity passed. | Broad cross-format regressions, physical tests and hosted CI remain outstanding. Split the large audience component and add independent corpus fixtures. | Local suite passes |
| Production deployment readiness | 4/10 | .github/workflows/ci.yml, apps/web/cache.mjs, apps/web/serve.mjs, deploy/Caddyfile, backend/migrations/versions/v2_limits.py. Clean web installation matched the built service worker hash. APK and test APK built. | No hosted run, public TLS, signed mobile release, live PostgreSQL/identity, restore exercise or owner licence decision. Complete staging checks with separate approval. | Hold |

## Decision receipt

- **Verdict** — PROCEED WITH CONDITIONS for private local evaluation. Production and scientific release remain on hold.
- **Reasoning** — Real end-to-end evidence exists for the supported format subset. Unsupported and unverified workflows remain material to the broader promise.
- **Strongest advantage** — The presenter can examine actual alternatives and retain an editable, independently checked copy without sending a deck to a service.
- **Strongest disadvantage** — Coverage can describe a small fraction of the visual material on a complex slide.
- **Conditions** — Pass the native corpus, complete the hardware, security, capacity, accessibility and AI gates, then review the narrower engineering release separately from human validation.
- **Devil’s note** — The Judge upheld the ruling after considering a reduced release scope.
- **Bench note** — Single-chat simulated isolation, professional persona, read-only review of the local repository, rendered artifacts and test results. VERDICT HOLDS. Hosted CI, external systems, additional renderers, physical venues and study participants were unobserved.
