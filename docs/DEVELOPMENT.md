# Development runbook

Start in the repository root. The [quick start](../README.md#quick-start) builds the browser app. Each additional component has an independent setup.

## Web validation

Use Node.js 24 and npm 11. In PowerShell, use `npm.cmd` and `npx.cmd` if script execution is restricted.

```powershell
npm.cmd ci
npx.cmd playwright install chromium --only-shell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run e2e
```

Playwright starts the built static server on 127.0.0.1 port 4180. Set PORT to a free port when testing a different build. Restart after rebuilding because each server indexes a fixed set of files at startup. The visual test writes local screenshots to `docs/screens` in both themes at six viewport sizes. The curated README images live in `docs/images`.

For isolated checks of malformed files, large originals, and revision conflicts, run

```powershell
Push-Location apps/web
node tests/ingest.browser.mjs
node tests/storage.browser.mjs
Pop-Location
```

## Component checks

| Component | Prerequisites and setup | Run in the component directory |
| --- | --- | --- |
| [Android](ANDROID_SETUP.md) | JDK 21, Android SDK 36.1 | `.\gradlew.bat lintDebug testDebugUnitTest assembleDebug assembleDebugAndroidTest --max-workers=1` then `python test_migration.py` |
| [Rust](../core/rust/README.md) | Stable Rust, Python for the numerical check | `cargo test --workspace --locked`, `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings`, `python scripts/verify_math.py` |
| [Research](../research/README.md) | Python 3.10, research virtual environment | `python -m unittest discover -s tests -v` then `python -m experiments.evaluate --synthetic` in that environment |
| [Backend](API.md) | Python 3.10, backend virtual environment | `python -m pytest -q --cov=app`, `ruff check .`, `mypy app` in that environment |

For the optional relay integration test, set up `backend/.venv` using the API guide. Run `node tests/relay.live.mjs` from `apps/web`. The test launches an isolated loopback process with a temporary database and an ephemeral owner key.

## Contracts

Run `python scripts/contracts.py` for record types and `backend/.venv/Scripts/python.exe backend/schema.py` for the profile and measurement JSON Schemas. Review generated diffs, format the generated code, and rerun affected clients. Runtime validators enforce numerical relationships beyond JSON Schema.

## Release checks

Test offline restoration after the production worker finishes installing. Check browser storage and exported files independently. A green web suite does not verify camera hardware, Android scheduling, cross-device repeatability or human recognition. See [implementation status](IMPLEMENTATION_STATUS.md) and [release readiness](RELEASE_READINESS.md).

