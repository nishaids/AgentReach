# Engineering plan and acceptance register

Baseline fbb3367. Work locally. Production publication, licensing and research approval are separate owner decisions.

## Inspection and decisions

The browser previously parsed PDF and raster inputs in a worker. The desk sorted one selected seat and the grid search adjusted one seat on one slide. The old chart replacement was sample-specific. That control has been retired. Only historical saved revisions can still display the legacy example. The reference kernel and optional relay operate separately. AR1 and experiments need validation beyond software fixtures. Baseline web tests passed 30/30.

Tribunal review, professional simulated roles. High impact, reversible changes. Each case uses a settled advocate and critic, a conditional ruling and a challenge review.

| Decision | Advocate | Critic | Judge | Devil's advocate |
| --- | --- | --- | --- | --- |
| Patch the source OOXML package | Preserves native objects and hidden content | Reconstructing a scene can lose formatting or execute unsafe content | PROCEED WITH CONDITIONS. Bound archive expansion and change only explicitly supported properties | VERDICT HOLDS if untouched parts and source runs survive a reparse. Renderer parity needs independent checking |
| Compute coverage per occupied seat | Identifies a failing position even when the selected seat passes | Averages hide unsupported graphics and obstruction | PROCEED WITH CONDITIONS. Track unknowns and worst-case metrics per slide | VERDICT HOLDS. Declare the eligible elements and bounds |
| Deterministic execution with optional explanations | Reproducible local geometry and verifier vetoes | Agent labels can hide duplicated work or a disclosure path | PROCEED WITH CONDITIONS. Route by capabilities and isolate untrusted content | VERDICT HOLDS only with measured reuse and explicit consent |
| Local release checks | Isolates offline workflow from optional services | Passing preview tests cannot prove production behavior | PROCEED WITH CONDITIONS. Verify headers against built artifacts, automate checks and keep deployment gated | VERDICT HOLDS pending external validation |

## Plan, trace and evidence

[Final tribunal and scored gates](ACCEPTANCE.md) · [Benchmarks](PERFORMANCE.md) · [Security and operations](OPERATIONS.md)

| Brief | Implemented phase and evidence | State |
| --- | --- | --- |
| 1, 14, 15 | Reviewed baseline fbb3367, recorded the original gaps above, tested locally, reassessed readiness in [the final audit](ACCEPTANCE.md). | Local review complete |
| 2, 3 | [Archive](../apps/web/src/archive.ts) and [native parts](../apps/web/src/presentation.ts) retain source content. Offline tests import PPTX and run English OCR. | Partial. Native rendering and language coverage limited |
| 4, 5 | [Analysis](../apps/web/src/audience.ts), [strategies](../apps/web/src/pipeline.ts) and [separate verification](../apps/web/src/verify.ts) evaluate eligible runs, including irregular seats, locks and screen changes. PowerPoint reopening passed. | Supported subset verified |
| 6 | [Guidance](../apps/web/src/guidance.ts), [worker lifecycle](../apps/web/src/useAudience.ts) and [user workflow](../apps/web/src/AudiencePanel.tsx) route advice, proposals and opt-in preferences. | Partial. Live model, semantic retrieval, history and complete agent evaluation pending |
| 7 | Controlled capture, paired ranges, setup confirmation, migration and consent. [Android evidence](ANDROID_EVIDENCE.md) | Build and JVM checks passed. Hardware gate open |
| 8 | [Research record](RESEARCH_EVIDENCE.md), [protocol](EXPERIMENT_PROTOCOL.md) and [model card](MODEL_CARD.md) cover A–F, ablation and grouped holdout. | Synthetic evidence only |
| 9, 10 | Local benchmarks, bounded imports, release headers, scoped authorization, retention, admission and [relay verification](RELAY_EVIDENCE.md). | External scale and defensive verification pending |
| 11, 12 | New workspace and offline indicator. Local unit, browser, lint, type, migration, native and API checks. | Chromium and host coverage only |
| 13 | [CI](../.github/workflows/ci.yml), versioned artifacts, static server, proxy example, backup, rollback and licence options. | Clean local web build verified. No publication or licence assignment |

## Supported workflow

1. Build as in [development](DEVELOPMENT.md). Open /workspace/new. Wait for the offline-ready message on the same browser and origin before disconnecting. A different hostname or port has different storage. The project stays in this browser.
2. Choose a standard, unencrypted PPTX, PDF or raster image. Import limits are 25 MiB and 80 pages. For PPTX allow at most 2,048 classic ZIP members, 72 MiB expanded total, 4 MiB per XML or relationships part, 20 MiB per other part, 600 top-level objects per slide and a 48 Mi-character serialized preview budget. Unsupported structures can cause a refusal. No signed or macro-enabled presentation workflow is supported.
3. In Room choose the physical configuration. Under Analyze audience choose occupied seats or import an array such as `[{"id":"Tier 2","x":-2.4,"z":14,"eye":3.1,"blocked":false}]`. Units are metres from screen centre horizontally, perpendicular distance and eye height above the reference floor. Omit unoccupied seats. Explicit positions stay fixed across room changes until reset. At most 1,000 positions and three million seat-by-text combinations are evaluated. The detailed measurement download stops at 150,000 combinations.
4. Inspect every slide's worst position, heatmap, below-target counts, unknowns, assumptions and per-seat export. A blocked seat cannot pass. The pinhole comparison uses a fixed 65-degree horizontal field of view. It illustrates apparent scale. View it without perspective to inspect the edits.
5. Adjust allowed font growth and effort weight. Screen growth is a physical scenario and requires a real display change. Only selected font edits are written into a PPTX. Review all remaining shortfalls. Apply a proposed revision across the deck or restrict a font-only strategy to one slide. Undo and redo are local. Export, reimport and inspect the native layout before presenting.

## Format and model limits

- The eligible unit is an isolated, explicitly sized, single-run text shape with supported transforms. The renderer estimates line advance, font metrics and placement. Referenced PNG and JPEG pictures can appear in the approximation. Mixed runs, placeholder inheritance, chart and table internals, groups, equations, SmartArt, diagram strokes, embedded objects, animation, masters and nontrivial transforms have no verified reconstruction. A preserved part may be invisible in the browser preview. The source package can contain notes, links and metadata.
- An empty measurement set stays unknown. The numerical percentage for mixed slides describes only supported text. Angles use a nominal 0.70 em letter height. No whole-slide readability or disability accommodation guarantee follows. Screen growth and font edits are a bounded candidate search. No arbitrary slide splitting, full reflow, chart redesign, narrative rewriting or PDF rewriting is available.
- Local OCR runs on request for text-free raster and PDF pages. English, Tamil and Hindi assets ship with the build. Only the English smoke test was measured. Confidence and bounding boxes are recognizer estimates. OCR never modifies source numbers. See [scientific limits](SCIENTIFIC_LIMITATIONS.md).
- The worker runs bounded deterministic tasks. It validates input, computes coverage, conditionally searches and ranks alternatives and delegates veto checks to a separate mathematical implementation. Users can cancel or retry. The worker timeout is 30 seconds. This is a functional routed pipeline with shared typed inputs. Full agent isolation and every requested AI capability are still open.
- Curated evidence is ranked by lexical overlap. The optional on-device explanation uses a ready browser LanguageModel only on request. Fixed guidance can be cloned for two minutes if the API supports it. No presentation text is supplied. Without a model the normal calculations and cited advice remain available. The application cache is independent. Project preferences expire on access after 30 days. Private historical learning is disabled.

## Regression ledger and acceptance checklist

- [x] Baseline web suite 30 tests. Final npm lint, TypeScript build, 35 unit tests, browser ingestion script, 11 Chromium tests and live loopback protocol passed. The final Chromium suite took 31.5 seconds. The browser audit is limited to the tested pages. Vite still emits bundler warnings.
- [x] After a generated service worker accidentally included a Node-only import, offline readiness timed out. Corrected the generator and checked the output syntax. Disconnecting before worker activation also reproduced a failed reload. The workspace now waits for actual control before indicating readiness. Immediate offline reload passed on the release server and localhost preview.
- [x] The lock regression initially tested paragraph-end formatting along with run size. Inspection showed a 9 pt end marker and an enlarged run. The current assertion checks the untouched slide byte-for-byte, the changed run and the preserved paragraph marker. A subsequent aligned-ink test incorrectly rejected margin overhang. The checker now measures at the actual insets and enforces the outer shape plus an inner line-width reserve. The original two-slide enlargement test passes.
- [x] [Synthetic fixture](../packages/fixtures/revenue.pptx), 70 positions. The independent PowerPoint test measured text widths of 173.00 and 133.72 pt at 15 pt with height 18 pt inside 504 × 100.8 pt shapes. Run scripts/check-powerpoint.ps1 on Windows with PowerPoint installed after the test suite.
- [x] Full 80-seat offline preview. Three alternatives. The selected revision raised 42/80 to 80/80 positions at 12 arcmin and the minimum rose from 7.74 to 13.39 arcmin. PowerPoint measured the two 15.5 pt runs at 178.25 and 138.04 pt wide and 18.6 pt high. Two labels in a synthetic deck do not establish general accuracy.
- [x] A generator dependency chain initially reported two high npm findings. Retained the synthetic fixture and removed the generator. The final npm audit returned zero findings. Independent clean installation added 211 packages and the final content-derived service worker SHA-256 matched both builds, `29D6414D9119598F19F5D4D48904C62027FBA200A4DF06C385B31462CED47F25`.
- [ ] External model and provider integration, browser matrix, complex native corpus, device capture, staging load, operational security and restore tests remain acceptance gates.
- [ ] Physical and human validation require suitable devices, displays, institutional approval and consent. No study was performed. Production publication and licence decisions remain with the owner.
