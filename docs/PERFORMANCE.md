# Local engineering measurements

Measured on Windows x64, AMD Ryzen 7 7445HS, approximately 15 GiB of OS-visible RAM. Samples are synthetic. Percentiles use nearest rank. Timings vary with browser, fonts, storage, power mode and other work. These runs do not establish service objectives.

## Browser

Run `npm run build` at the root and `node tests/benchmark.mjs` in apps/web with Chromium installed. The script launches the built server on loopback port 4187, closes it on exit and uses a disposable browser profile. Node 24.14.0 and headless Chromium 161.0.8219.4 ran 25 iterations using packages/fixtures/revenue.pptx, 50,780 bytes, two slides, two supported labels, 80 positions. Each iteration imports into a new project in the same browser, visits Audience, selects 70 seats, then restores 80. The service worker is warm. Projects accumulate during the run. All 25 cycles completed. With 25 observations P99 is just the maximum.

| Metric | P50 | P95 | P99 |
| --- | ---: | ---: | ---: |
| File input through first visible extracted text, ms | 873.952 | 910.233 | 921.731 |
| Uncached worker with startup and message transfer, ms | 77.200 | 97.300 | 150.300 |
| Worker validation and seat coverage, ms | 4.600 | 6.600 | 7.200 |
| Remaining worker work including redesign, fit and ranking, ms | 33.600 | 41.300 | 53.300 |
| Cached analysis lookup including key construction, ms | 9.900 | 12.300 | 12.600 |
| Longest interval of a 10 ms timer during audience interaction, ms | 53.800 | 59.800 | 74.700 |
| Chromium used JS heap after reset, MiB | 65.757 | 106.895 | 107.244 |

All 25 restores hit the project cache. The uncached and restored 80-seat jobs have the same inputs. The difference between median durations was 67.3 ms. The cache is limited to six jobs and an estimated 8 MB of serialized data. The heap sample excludes GPU memory and other processes. The interval measures scheduling delay during interaction, with no coverage of import stalls. An initial probe attached before navigation lost its timer. The rerun attaches after the quote appears. The application displays per-project counters. No model was available for measuring generation time, prefix savings or token reuse. A session-cloning test double only checks API routing. A blinded assessment of recommendation quality, semantic retrieval and component ablations is outstanding.

## Numerical dispatch

After the [WASM build](../core/rust/README.md), run `node core/rust/scripts/bridge-benchmark.mjs` from the root. For each implementation there are five warmup and 100 measured batches. Each batch sums 10,000 angular heights over 120 distances and checks equality to within 0.000001 arcmin.

| Milliseconds per batch | P50 | P95 | P99 |
| --- | ---: | ---: | ---: |
| TypeScript direct | 0.2106 | 0.5756 | 0.7755 |
| WASM using the current per-call JSON interface | 37.9302 | 42.7116 | 44.2263 |

Retain TypeScript for scalar runtime calculations. This test includes serialization costs. It cannot establish raw kernel speed, batched SIMD performance or suitability for Kotlin. The 410,827-byte WASM binary passed shared parity tests.

## Optional profile relay

Run `python benchmark.py` inside the backend environment. Python 3.10.6, in-process ASGI, SQLite, 400 requests per mode, concurrency eight, 90% reads and 10% creates. Measurements exclude TLS and network transport.

| SQL owner quota | Requests/s | P50 ms | P95 ms | P99 ms | Failed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Off | 109.64 | 64.230 | 125.854 | 149.559 | 0 |
| On | 52.35 | 98.682 | 345.282 | 934.382 | 0 |

Shared quota adds significant contention locally. Test the actual PostgreSQL deployment before selecting pool and queue sizes. Keep quotas enabled where required. No billable inference calls were made. Monetary cost per operation, CPU energy, Android capture latency and the 100,000-client target remain unmeasured. Static cache distribution and local computation remove deck traffic from the relay. They do not establish concurrent capacity. Model cold asset downloads including OCR, peak egress, cache misses and profile traffic separately in an approved staging load test.
