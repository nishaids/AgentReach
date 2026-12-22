> **Current assessment** · See [the room-aware acceptance register](UPGRADE.md) and [release operations](OPERATIONS.md). The notes below record the earlier fbb3367 baseline.

Feature | Status | Implementation location | Tests | Known limitations | Next action
---|---|---|---|---|---
Local document processing | TESTED | apps/web/src/ingest.worker.ts | Chromium positive and negative files, 10-page deck | no OCR | more complex fonts
Persistence | TESTED | apps/web/src/store.ts and originals.ts | Chromium large-file bytes, conflict, offline, delete | OPFS and IndexedDB are separate transactions | orphan recovery on crash
V1 contracts | TESTED | packages/contracts, scripts/contracts.py, backend/app/contracts.py | Android fixture to Zod, QR, Rust and Pydantic | record types use references, referential integrity is caller owned | fuzz malformed payloads
Calibration | TESTED | apps/web/src/Pattern.tsx and packages/contracts/evidence.ts | Chromium manifest and synthetic Android checks | QR is headless | physical capture
Numerics | TESTED | core/rust and Web and Kotlin reference functions | golden, property and WASM smoke | web and native runtime ports separate | WASM and JNI integration
Corrections | TESTED | apps/web/src/analysis.ts and corrections.ts | exhaustive dominance oracle and veto cases | bounded seat/display search and boxed layout variants | render-aware font fitting
Closed loop | TESTED | apps/web/src/analysis.ts and core/rust | synthetic comparable, opposing, invalid changes | uncalibrated deadband | repeated real captures
Research software | TESTED | research/experiments | 18 tests and five synthetic CLI runs | no human evidence | approved study
Recognition | REQUIRES_REAL_WORLD_VALIDATION | docs/MODEL_CARD.md | model output locked | no consenting observations | held-out calibration
Android | REQUIRES_REAL_WORLD_VALIDATION | apps/android | JVM, lint, APKs and SQLite migration | no device or emulator | AR1 burst and scheduling
Queue | IMPLEMENTED | apps/android/app/src/main/java/dev/agentreach/SyncQueue.kt | consent and migration tests | local staging only | authorized foreground transfer
Optional relay | TESTED | backend, apps/web/src/relay.ts | SQLite, ASGI, live localhost and migration | no production identity provider or browser guest viewer | PostgreSQL integration tests
Container runtime | BLOCKED | backend/compose.yaml | config validation | daemon unavailable | start isolated deployment
Deterministic coordination | TESTED | apps/web/src/coordination.ts | Vitest and browser deny, save, forget | headless library | evaluate invalidation and registry coverage
Web accessibility | TESTED | seat and slide controls | Playwright axe audit, keyboard and fallback checks | automated coverage only | manual assistive technology checks
Final nonvisual regression | TESTED | README.md | 30 Vitest, 8 Rust, 13 JVM, 1 host migration, 18 research, 12 API, 4 functional E2E | earlier accessibility audit resolved in web integration | physical Android run
Stitch web UI | TESTED | apps/web/src | Chromium workflow, offline, theme and viewport checks | Auditorium artwork illustrates perspective. Recognition remains locked. | Check with a physical display
