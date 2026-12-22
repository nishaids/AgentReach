# AgentReach architecture

[Overview](../README.md) · [Developer setup](DEVELOPMENT.md) · [Measurement limits](SCIENTIFIC_LIMITATIONS.md)

![AgentReach browser, Android and independent tools](images/architecture.svg)

## Room-aware workflow

The PPTX path uses [ZIP limits](../apps/web/src/archive.ts) before the browser DOM parser and a [native part map](../apps/web/src/presentation.ts). Each eligible run is addressed by slide path and native shape ID. The source blob stays separate from the revision map. The application never replaces a slide with its canvas preview. OCR runs in a local worker on demand for text-free raster and PDF pages. See [scope and gates](UPGRADE.md).

The [worker supervisor](../apps/web/src/useAudience.ts) sends geometry and shape descriptions without images to [deterministic analysis](../apps/web/src/pipeline.ts). A job validates constraints, tests each supported block from each occupied position, skips redesign if the current coverage needs no edits and only proposes supported interventions. Font growth is bounded in half-point increments. Screen growth is opt-in. The independent [verifier](../apps/web/src/verify.ts) vetoes violations. Export reopens the actual output, reverses allowed property changes for XML comparison and compares untouched package members byte for byte.

Evidence search and explicit project memory run in [guidance.ts](../apps/web/src/guidance.ts). The optional on-device draft receives trusted instructions, curated references and a count. No model output can issue a command or change an edit. The older selected-seat solver remains available for seat moves. The two engines answer different questions.

## Runtime boundaries

The browser can complete an analysis with a local file and room dimensions. Android can add observations from a physical display. A user transfers the profile file between devices. The optional API is independent of that path.

```mermaid
flowchart LR
    Spec[Versioned contracts] --> TS[TypeScript validators]
    Spec --> KT[Kotlin records]
    Spec --> PY[Python records]
    Spec --> RS[Rust records]
    Tests[Shared golden fixtures] -.-> Web[Browser geometry]
    Tests -.-> Phone[Android geometry]
    Tests -.-> Ref[Rust reference]
    TS --> Web
    KT --> Phone
    RS --> Ref
    PY --> Service[Optional profile API]
    Phone -->|Profile JSON| Web
```

The clients calculate geometry in [TypeScript](../apps/web/src/geometry.ts) and [Kotlin](../apps/android/app/src/main/java/dev/agentreach/Geometry.kt). The [Rust reference](../core/rust) has a WebAssembly smoke test. Neither client depends on a Rust runtime binding. The [record generator](../scripts/contracts.py) and [schema export](../backend/schema.py) handle separate parts of the data contract.

## Document and persistence pipeline

```sequenceDiagram
    actor User
    participant App as Browser workspace
    participant Worker as Import worker
    participant Files as OPFS
    participant DB as IndexedDB
    User->>App: Choose PDF or image
    App->>Worker: Bounded file
    Worker->>Worker: Validate and render pages
    Worker-->>App: Previews, text boxes and pixel ranges
    opt Original at least 1 MiB and OPFS available
        App->>Files: Write a per-project original
        Files-->>App: File reference
    end
    App->>DB: Save project and document in one transaction
    DB-->>App: Project ID
    User->>App: Change room or target
    App->>DB: Save revision with expected version
    alt Version is current
        DB-->>App: Saved
    else Another tab wrote a newer revision
        DB-->>App: Conflict
        App-->>User: Report unsaved changes
    end
```

- [Import](../apps/web/src/ingest.worker.ts) keeps canvas rendering off the UI thread. A page without extracted runs retains its preview. It receives no invented letter measurements.
- [Originals](../apps/web/src/originals.ts) uses IndexedDB for smaller files and when OPFS is unavailable. The [project store](../apps/web/src/store.ts) attempts to release the new file if the database write fails. A crash between stores can leave an orphan.
- [Studio](../apps/web/src/Studio.tsx) keeps up to 40 past configurations and serializes saves. Revision history preserves edits separately from the imported file.
- The [production service worker](../apps/web/cache.mjs) precaches the application shell and bundled assets. A completed first load is needed before offline use.

## Geometry and optimization

The projection scale in metres per page unit is the smaller of screen width divided by page width and screen height divided by page height. The centered fit preserves aspect ratio. For a text run the nominal letter height is 0.70 times its em size times this scale.

For vectors **u** and **v** from the eye to the upper and lower endpoints of the modeled letter, [span](../apps/web/src/geometry.ts) computes

```math
\theta_{\mathrm{arcmin}} = \frac{10800}{\pi}\operatorname{atan2}\left(\lVert\hat{u}\times\hat{v}\rVert,\hat{u}\cdot\hat{v}\right)
```

An imported profile supplies width, frontal distance and offset. The room model still supplies the screen base and eye height. The search operates on declared grid seats. Applying a grid change requires detaching a separate imported position.

```mermaid
flowchart TD
    Page[Text boxes and projected size] --> Enumerate[Enumerate seat moves and screen growth]
    Room[Room bounds and target] --> Enumerate
    Enumerate --> Bounds[Minimum angular height over all runs]
    Bounds --> Interval[Evaluate cap-height sensitivity]
    Interval --> Test{Lower bound meets target?}
    Test -->|Yes| Verify[Recompute from elevation differences]
    Verify -->|Pass| Pareto[Remove dominated choices]
    Pareto --> Rank[Rank by effort and angular size]
    Test -->|No| Uncertain{Upper bound meets target?}
    Uncertain -->|Yes| Ask[Flag uncertainty when it affects the decision]
    Uncertain -->|No| Reject[Record a violated target]
    Rank --> Review[Review or apply a reversible model change]
```

[The solver](../apps/web/src/analysis.ts) minimizes normalized effort and favors larger minimum angles. A candidate dominates another when its effort is no greater, its angle is no smaller, and at least one criterion improves. The result is exact only over the declared candidates. The [layout helpers](../apps/web/src/corrections.ts) check rectangular edits separately. The workspace does not rewrite arbitrary source PDFs.

## Physical measurement and verification

```mermaid
sequenceDiagram
    participant Web as Web target
    participant Phone as Android
    actor Operator
    participant Studio as Verify panel
    Web-->>Phone: Project AR1 markers and session strip
    loop Baseline and repeat
        Operator->>Phone: Enter dimensions and check framing
        Phone->>Phone: Check alignment, sampling and clipping
        Phone->>Phone: Calculate patch contrast and bar modulation
        Phone-->>Operator: Review and export profile
        Operator->>Studio: Import versioned JSON
    end
    Operator->>Studio: Describe intervention and confirm controls
    Studio->>Studio: Check identity, time order and geometry
    Studio-->>Operator: Result or reason to withhold a comparison
```

The [target](../apps/web/src/Pattern.tsx) and [Android implementation](../apps/android/app/src/main/java/dev/agentreach/Vision.kt) share the AR1 layout. A comparison requires two distinct revisions, a common venue, device, session, width, distance and offset, and a later repeat capture. The exploratory deadband is ±0.02. Opposing changes beyond that band are inconclusive. See [capture instructions](ANDROID_SETUP.md) and [scientific limitations](SCIENTIFIC_LIMITATIONS.md).

## Optional profile relay

```mermaid
flowchart LR
    Caller[Explicit API caller] --> Client[Profile adapter]
    Client -->|Owner token and profile| API[FastAPI]
    API --> Gate{Revision and operation check}
    Gate -->|New write| DB[(SQLite or PostgreSQL)]
    Gate -->|Retry| Receipt[Prior receipt]
    Gate -->|Stale revision| Conflict[Conflict]
    DB -->|Owner grants access| Share[Expiring snapshot]
    Share -->|Scoped token| Guest[Guest API reader]
```

The [adapter](../apps/web/src/relay.ts) and [service](API.md) exchange profiles. No background upload is connected to the project UI. Android's [work queue](../apps/android/app/src/main/java/dev/agentreach/SyncQueue.kt) validates staged operations locally. It has no HTTP sender. Snapshot expiry, revocation, and deletion have distinct semantics described in the API guide.

## Evidence coordination and research

[Coordination helpers](../apps/web/src/coordination.ts) are deterministic. The registry searches supplied claims, the bounded cache keys results by document, page, room, revision and method, and venue memory requires confirmation. Saving a venue profile is independent of project history.

```mermaid
flowchart TD
    Registry[Validated evidence registry] --> Retrieve[Exact word search]
    Key[Document and revision key] --> Cache[Bounded result cache]
    Consent[Explicit profile consent] --> Memory[(Venue memory)]
    Input[Page, room and optional profile pair] --> Orchestrate[Validate and detect issues]
    Orchestrate --> Grid[Grid search if eligible]
    Orchestrate --> Pair[Compare measurements if supplied]
    Grid --> Trace[Stage trace and evidence]
    Pair --> Trace
    Trials[Synthetic or approved trial data] --> Eval[Offline grouped evaluation]
    Eval --> Metrics[Metrics and calibration bins]
    Metrics --> Research[Local research viewer]
    Eval --> Export[Experimental model export]
```

Retrieval, caching, memory and orchestration are library capabilities. They do not depend on a language model. The [research tools](../research/README.md) run separately. The web viewer imports evaluation JSON for inspection. Model export cannot unlock human-facing recognition. The [model card](MODEL_CARD.md) defines that gate.

