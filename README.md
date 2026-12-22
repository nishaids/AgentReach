<div align="center">

# AgentReach

**How large does a chart label look from the back row?**

Inspect a presentation from any seat, compare changes to the room or slide, and record what changed on the physical display.

[Quick start](#quick-start) · [Sample analysis](#sample-analysis) · [Architecture](#architecture) · [Pipeline](#analysis-pipeline) · [Development](#development)

</div>

[![AgentReach workspace with the original rainfall chart on the left, an illustrative projection on the right, and a 9.29 arcminute label in the inspector](docs/images/workspace.png)](docs/images/workspace.png)

AgentReach runs in your browser. It fits each page to a modeled screen, calculates the angular height of extracted text, and ranks changes against a target you choose. The optional Android app measures contrast and detail from a projected reference pattern.

> **Validation status** · The geometry is calculated. The auditorium image illustrates perspective. Camera readings include the effects of the camera and display. Human recognition prediction remains disabled. See [measurement limits](docs/SCIENTIFIC_LIMITATIONS.md).

## Quick start

Use Node.js 24, npm 11, and a browser with Web Workers and OffscreenCanvas. The sample needs no account, API key, Android device, or backend.

```sh
git clone https://github.com/nishaids/AgentReach.git
cd AgentReach
npm ci
npm run build
npm run preview
```

Open [the workspace](http://localhost:4173/workspace), wait for **Ready for offline use on this device**, and select **Try sample project**. The browser generates a ten-page PDF called *Where rain goes*.

- For development, run `npm run dev` and use the URL printed by Vite.
- On Windows, double-click [Preview AgentReach.cmd](Preview%20AgentReach.cmd) after installing dependencies. Run `npm run build` again after source changes.
- Import PPTX, PDF, PNG, JPEG or WebP files up to **25 MiB** and 80 slides or pages. On text-free PDF pages or images choose **Run local OCR**. Check every recognized number.

### Try an editable deck

![Three proposed corrections and the occupied-seat map for the synthetic two-slide PowerPoint fixture](docs/images/audience-pptx.png)

In the default 80-seat model, 42 positions met the 12′ target on both labels. Applying the highest-ranked revision brought the smallest modeled angle from 7.74′ to 13.39′ and all 80 positions met the target. This example measures geometry for two supported text runs. Human recognition remains unknown.

1. Open the [two-slide PowerPoint fixture](packages/fixtures/revenue.pptx) in the workspace. In **Room**, enter the active screen dimensions and seating layout.
2. Choose **Analyze audience**. Set attendance, toggle grid positions or import measured positions in metres. Inspect the worst seat on each slide. Uncheck the seat view for a larger side-by-side comparison.
3. Lock shapes that must stay unchanged. Review the proposed font sizes and remaining shortfalls. Apply a revision, then **Export corrected PPTX**. Open the downloaded copy in PowerPoint to check fonts and wrapping.

The optimizer can enlarge isolated, explicitly sized single-run text. Unsupported items remain in the original package and require manual review. A high percentage applies only to the measured text. [Scope and acceptance evidence](docs/UPGRADE.md) · [Deployment checks](docs/OPERATIONS.md) · [Benchmarks](docs/PERFORMANCE.md)

## Sample analysis

Select **slide 3** in the sample deck. In the default lecture hall, the smallest chart label at seat **G07** spans **9.29′**. The example target is **12′**. One arcminute (′) is one sixtieth of a degree.

![Three modeled results for a five-metre screen. The original chart at G07 is below 12 arcminutes. Moving to D07 or using larger labels at G07 exceeds the target.](docs/images/comparison.svg)

1. Open **Compare strategies**. With the original 5 m screen, moving three rows forward to **D07** raises the minimum to **13.61′**.
2. For the illustrated comparison, select slide 9 and inspect the larger labels at G07. The two sample pages are independent. Use **Analyze audience** to check all ten pages.
3. Open **Report** to print or save a PDF, export a JSON record, or download the page metrics as CSV.

The numbers above come from the bundled [synthetic deck](apps/web/src/sample.ts). The target is adjustable. Meeting it establishes a geometric condition, with no guarantee that a viewer can read the text.

| [Explore the 3D room](docs/images/room.png) | [Compare feasible changes](docs/images/optimize.png) |
| --- | --- |
| ![3D lecture hall with selected seat G07 and a sightline to the screen](docs/images/room.png) | ![Effort versus minimum angular height with four feasible choices](docs/images/optimize.png) |

## Architecture

![System diagram showing browser import, room geometry, decision engine, report, local storage, Android profile transfer and separate development tools](docs/images/architecture.svg)

The web app owns the document and project history. Android can supply a versioned room profile through an explicit file transfer. The numerical reference, research experiments, and profile relay run independently.

| Component | Implementation | Responsibility |
| --- | --- | --- |
| [Web workspace](apps/web) | React, TypeScript, Vite, PDF.js, Three.js | Import pages, inspect a seat, compare revisions, export evidence |
| [Android capture](apps/android) | Kotlin, Compose, CameraX, OpenCV, Room | Capture the AR1 target, review markers and export a profile |
| [Shared contracts](packages/contracts) | JSON Schema, Zod, generated records | Keep units, identifiers, provenance and unknowns consistent |
| [Numerical reference](core/rust) | Rust, WebAssembly | Check numerical behavior against [shared fixtures](packages/fixtures) |
| [Profile relay](backend) | FastAPI, SQLAlchemy, Alembic | Optional authenticated profile storage and expiring snapshots |
| [Experiments](research) | Python, offline evaluation, ONNX | Compare feature sets and inspect calibration on labeled trials |

[Architecture diagrams and design decisions →](docs/ARCHITECTURE.md)

## Analysis pipeline

```mermaid
flowchart TD
    A[PDF or image] --> B[Render pages in a worker]
    P[PPTX] --> Q[Bound archive and map native shapes]
    Q --> D
    Q --> R[Retain unmodified source package]
    B --> C{Extractable text?}
    C -->|Yes| D[Fit runs to the screen]
    C -->|No| E[Optional local OCR or manual review]
    E -->|Recognized lines| D
    F[Seat and screen geometry] --> D
    D --> G[Calculate angular height per run]
    G --> H[Compare occupied positions and rank bounded edits]
    H --> V[Check fit and angles per seat]
    R --> T[Patch approved runs]
    V --> T
    T --> U[Reopen and verify before download]
    H --> I[Verify feasible candidates]
    I --> J[Evidence report]
    E --> J
    K[Baseline and repeat AR1 profiles] --> L{Comparable captures?}
    L -->|Yes| M[Compare contrast and detail]
    L -->|No| N[Withhold a gain claim]
    M --> J
    N --> J
```

**Geometry.** The [analyzer](apps/web/src/analysis.ts) fits the page into a 16∶9 screen and estimates capital height as 0.70 em. It calculates the angle between the rays from the selected eye position to the top and bottom of each letter model. The inspector lists the smallest angles first.

**Optimization.** The solver searches up to three rows forward and up to 30% more screen width in 10% steps, within the room limits. It filters feasible choices, checks the worst-case angle independently, and ranks the remaining trade-offs by effort and angular size. The original file stays unchanged.

**Physical verification.** Open [Calibrate](http://localhost:4173/calibrate), fit all four AR1 markers on the display, and take a baseline with the [Android app](docs/ANDROID_SETUP.md). Change one condition, repeat with the same device and session, then import both JSON profiles in **Verify**. The comparison checks location, capture order, geometry, and operator confirmation. Conflicting changes are inconclusive.

[View the sample report](docs/images/report.png) · [Profile format](packages/contracts/profile.md) · [Measurement definitions](packages/contracts/evidence.md)

## Data and privacy

- **Local projects** live in IndexedDB. The browser uses its origin-private file system for originals of at least 1 MiB when available. The production service worker caches application assets for offline use.
- **Browser storage is device- and origin-specific.** Clearing site data can erase projects. Keep a separate copy of original files. Reports can contain extracted text and room details.
- **Venue memory** stores profiles you explicitly save. Removing a saved profile leaves copies in project history. Review [local storage settings](http://localhost:4173/settings) before sharing a device.
- **The optional relay** accepts profile records. The normal web workflow never uploads a deck or raw capture to it. Android's queue stages consented operations locally.

## Development

Run from the repository root after `npm ci`. The browser suite uses the production build on port 4173.

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium --only-shell
npm run build
npm run e2e
```

The browser suite covers editable PPTX export, custom seating, locks, local OCR, PDF import, offline restoration, 2D fallback, calibration exports, strategy changes and undo, responsive layouts, accessibility checks, and local research imports.

| Task | Guide |
| --- | --- |
| Build Android and capture a baseline | [SDK setup, tests and measurement procedure](docs/ANDROID_SETUP.md) |
| Test the Rust kernel or build WebAssembly | [Rust setup and parity checks](core/rust/README.md) |
| Run the optional local API | [Configuration, migrations and endpoints](docs/API.md) · [OpenAPI schema](backend/openapi.json) |
| Run offline experiments | [Python setup and synthetic pipeline](research/README.md) · [Model card](docs/MODEL_CARD.md) |
| Test storage, import and relay adapters | [Development runbook](docs/DEVELOPMENT.md) |
| Check current coverage | [Implementation status](docs/IMPLEMENTATION_STATUS.md) · [Release readiness](docs/RELEASE_READINESS.md) |

### Deployment

Serve `apps/web/dist` at the origin root over HTTPS. Route application paths such as `/workspace` and `/lab` to `index.html`, and serve `/assets/*` and `/sw.js` as files. Use the [release server](apps/web/serve.mjs) behind a TLS proxy as described in [operations](docs/OPERATIONS.md). Use `npm run preview` for local review. The optional API needs a separate deployment and security review.

### Roadmap

- Check AR1 repeatability, camera processing, and Android storage on physical devices.
- Exercise the optional relay against PostgreSQL and test expiry, concurrency, and deletion.
- Benchmark batched WebAssembly and Android native bindings. The [scalar bridge benchmark](docs/PERFORMANCE.md) favors TypeScript.
- Collect consented observations under the [experiment protocol](docs/EXPERIMENT_PROTOCOL.md) before considering recognition estimates.

