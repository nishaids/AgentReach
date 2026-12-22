# Optional local profile relay

Start from the repository root in PowerShell with Python 3.10.6 or use the prepared backend/.venv. The default DB is backend/agentreach.db. Bind loopback only. External deployment needs TLS, proxy-level body limits and throttling, durable secret storage and a separate review.

```powershell
Set-Location backend
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
$secret = .venv/Scripts/python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
$env:AR_OWNERS = @{ local = $secret } | ConvertTo-Json -Compress
.venv/Scripts/alembic.exe upgrade head
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --no-access-log --no-proxy-headers
```

For Docker Compose instead, keep AR_OWNERS in that shell and set a fresh database password on first setup. Keep the same password for an existing volume.

```powershell
$env:AR_DB_PASSWORD = .venv/Scripts/python.exe -c "import secrets;print(secrets.token_hex(32))"
docker compose config -q
docker compose up --build
```

The server has no preconfigured accounts. Each map key owns an independent namespace. Rotating its secret retains the data. Deleting an owner in configuration alone does not erase data. Local AR_ORIGINS takes a JSON array of explicit origins. Default cross-origin access is closed. The frozen web app CSP restricts requests to its own origin. Use a same-origin reverse proxy or the test client for the relay.

| Method and path | Contract |
|---|---|
| GET /health and /openapi.json | Public readiness and machine-readable API definition |
| POST /v1/profiles/{id} | Owner bearer plus Idempotency-Key, 8–128 alphanumeric characters, _ or -. JSON object with profile and baseRevision. Use null to create. Each update requires a fresh revisionId. |
| GET or DELETE /v1/profiles/{id} | Owner read or erase that profile, its receipts and shares |
| GET /v1/profiles | Ordered owner page with items and nextAfter. Pass after and limit from 1 to 100, default 50 |
| GET /v1/export | Streams the owner array in batches of 100. Concurrent edits may change the view |
| DELETE /v1/me | Erase all profile, share and receipt rows in the authenticated namespace. Credentials are separately configured. |
| POST /v1/profiles/{id}/shares | Owner sends ttlSeconds from 1 to 604800 and includeCamera boolean. Snapshot contains geometry and demo status. Optional contrast, detail and quality only. |
| GET /share/{sid} | Guest bearer token, expiry and revocation checked every read |
| DELETE /share/{sid} | Owner revocation also clears the stored snapshot |

Synchronize with explicit consent only. A retry of an identical operation returns the original revision acknowledgment. On 409, fetch the current revision and explicitly resolve the difference before issuing a new operation. Deletion clears replay receipts, so cancel old queued writes before deletion. A guest capability consists of the path and secret fragment in link. Pass it to relay(origin).guest(link) in apps/web/src/relay.ts. The client removes the fragment and supplies the secret as a bearer header to the configured origin. This is a headless protocol. Opening the link alone in a browser has no guest viewer. Do not log capability links. The service stores token digests, has no public document upload route, and never serves user HTML. Never use owner tokens on untrusted clients.

The separate ProfileFiles adapter is explicit offline archiving only. Protect its directory and delete any copies separately. An expiry task runs every AR_SWEEP_SECONDS (default 60). AR_PER_IP_MINUTE and AR_MAX_INFLIGHT apply per process. AR_SHARED_OWNER_MINUTE enables a shared SQL quota when positive. Size AR_POOL_SIZE against the database connection budget across all instances. See [release operations](OPERATIONS.md).

For federated authorization, leave AR_OWNERS empty and supply AR_OIDC as a JSON object with issuer (HTTPS), audience and keys (an administrator-pinned array of public RS256 verification JWKs). The relay expects at+jwt access tokens with iss, aud, sub, scope, iat and exp. Lifetime is capped at one hour. Grant the minimum of profiles:read, profiles:write, profiles:share and profiles:delete. Ownership derives from issuer and subject. To rotate, deploy old and new public keys with distinct kid values, switch issuance, then remove the old key after outstanding tokens expire. Remove compromised keys immediately. No external identity provider was provisioned. Enable AR_REQUIRE_HTTPS behind a trusted TLS endpoint and verify scheme forwarding. Never trust forwarded headers from arbitrary clients.

## Checks
From backend run
```powershell
.venv/Scripts/python.exe -m pytest -q --cov=app
.venv/Scripts/ruff.exe check .
.venv/Scripts/mypy.exe app
.venv/Scripts/python.exe schema.py
```
The checked-in backend/openapi.json also describes the wire API. From apps/web run node tests/relay.live.mjs for the isolated loopback smoke test. It uses a fresh SQLite directory and an ephemeral owner key.
