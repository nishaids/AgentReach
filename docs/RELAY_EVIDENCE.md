# Relay verification

## Implementation plan and review

At baseline 12 tests passed with 87% line coverage using Python 3.10.6 on Windows. The existing web adapter uses bearer credentials and explicit sync consent. The local app is independent of this API.

| Scope | Evidence needed | Baseline gap |
|---|---|---|
| §9, §13 | Indexed migration, bounded exports, capacity tests, synthetic ASGI benchmark | Unbounded list export, default pools, process-only admission |
| §10 | Tenant and role checks, rotation, expiry, failure handling | Static owner keys, no background purge, no SQLite row lock |
| §12 | Upgrade and downgrade, concurrent clients and retries, negative inputs | SQLite covered with no external identity fixture |

### Tribunal before implementation

High stakes, reversible local edits. Review mode uses isolated professional roles in one session.

| Decision | Advocate | Critic | Judge | Devil’s Advocate |
|---|---|---|---|---|
| Identity boundary | Externally issued short-lived access tokens give scoped access and revocable signing keys. SETTLED | Discovery requests create a network dependency. Trusting ID tokens can authorize unintended users. SETTLED | PROCEED WITH CONDITIONS. Pin issuer, API audience and public keys locally, require access token type and scopes, and prohibit mixing with static credentials. | VERDICT HOLDS. Test overlapping and retired keys. Real provider provisioning and incident handling are release gates. |
| Scaling and retention | A small atomic SQL counter lets replicas share an owner quota without another service. SETTLED | Counting every request amplifies database writes. Expiry without physical deletion leaves unnecessary copies. SETTLED | PROCEED WITH CONDITIONS. Bound in-flight requests, retain the IP guard, make SQL quotas configurable, index retention and page by key. | VERDICT HOLDS. Test two app instances against one database and bound cleanup batches. Require edge protection and PostgreSQL exercises before scaling. |


## Local evidence

The upgraded suite passed 19 tests at 93% application line coverage with Ruff and mypy passing. The web live loopback test exercised migration, explicit sync, load, scoped guest access and revocation. The dependency review reported no advisories in the 54 pinned backend dependencies. See [SBOM](../backend/sbom.cdx.json), [API](API.md) and [local latency table](PERFORMANCE.md). Docker Compose configuration validated. The Docker daemon was unavailable. The SQLite workload and locally issued test credentials do not cover live PostgreSQL, managed identity, TLS or multiple service instances.
