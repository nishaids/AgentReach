import asyncio
import json
import secrets
import time
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric.rsa import generate_private_key
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import Base, OwnerQuota, Room, Share
from app.limits import sweep
from app.main import Settings, create_app

fixture = json.loads(
    (Path(__file__).resolve().parents[2] / "packages/fixtures/android.json").read_text()
)
tenant = secrets.token_urlsafe(32)
other = secrets.token_urlsafe(32)
path = "/v1/profiles/hall"
body = {"baseRevision": None, "profile": fixture}
grant = {"ttlSeconds": 5, "includeCamera": True}


def auth(token=tenant):
    return {"Authorization": f"Bearer {token}", "Idempotency-Key": "operation0001"}


@asynccontextmanager
async def server(tmp_path, **changes):
    default = {
        "database_url": "sqlite+aiosqlite:///" + (tmp_path / "service.db").as_posix(),
        "owners": {"a": tenant, "b": other},
    }
    app = create_app(Settings(**(default | changes)))
    async with app.state.engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="https://relay.example"
        ) as client:
            yield app, client
    finally:
        await app.state.engine.dispose()


def signing_key(kid):
    signer = generate_private_key(public_exponent=65537, key_size=2048)
    public = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(signer.public_key()))
    return signer, public | {"kid": kid}


@pytest.mark.asyncio
async def test_rotating_keys_scope_and_identity(tmp_path):
    old, old_public = signing_key("first")
    new, new_public = signing_key("second")
    issuer = {
        "issuer": "https://id.example",
        "audience": "agentreach-api",
        "keys": [old_public, new_public],
    }

    def access(kid="first", typ="at+jwt", **changes):
        now = int(time.time())
        claims = {
            "iss": issuer["issuer"],
            "aud": issuer["audience"],
            "iat": now,
            "exp": now + 300,
            "sub": "presenter",
            "scope": "profiles:read",
        }
        return auth(
            jwt.encode(
                claims | changes,
                new if kid == "second" else old,
                algorithm="RS256",
                headers={"kid": kid, "typ": typ},
            )
        )

    async with server(tmp_path, oidc=issuer, owners={}) as (_, client):
        for headers in [
            auth(),
            access(typ="JWT"),
            access(kid="absent"),
            access(aud="another-service"),
            access(iss="https://other.example"),
            access(exp=0),
            access(exp=int(time.time()) + 4000),
            access(scope=[]),
        ]:
            assert (await client.get(path, headers=headers)).status_code == 401
        assert (await client.post(path, headers=access(), json=body)).status_code == 403
        assert (
            await client.post(path, headers=access(scope="profiles:write"), json=body)
        ).status_code == 200
        assert (
            await client.get(path, headers=access(sub="another-user"))
        ).status_code == 404
        assert (await client.get(path, headers=access(kid="second"))).json() == fixture
        assert (
            await client.post(path + "/shares", headers=access(), json=grant)
        ).status_code == 403
        assert (await client.delete(path, headers=access())).status_code == 403

    async with server(tmp_path, oidc=issuer | {"keys": [new_public]}, owners={}) as (
        _,
        client,
    ):
        assert (await client.get(path, headers=access())).status_code == 401
        assert (await client.get(path, headers=access(kid="second"))).json() == fixture
        assert (
            await client.delete(
                "/v1/me", headers=access(kid="second", scope="profiles:delete")
            )
        ).status_code == 204

    with pytest.raises(ValueError):
        create_app(Settings(oidc=issuer, owners={"a": tenant}))
    with pytest.raises(ValueError):
        create_app(Settings(oidc=issuer | {"keys": [old_public, old_public]}))
    with pytest.raises(ValueError):
        create_app(
            Settings(oidc=issuer | {"keys": [old_public | {"d": "private-material"}]})
        )


@pytest.mark.asyncio
async def test_paged_and_streamed_export(tmp_path):
    async with server(tmp_path) as (app, c):
        async with AsyncSession(app.state.engine) as session:
            session.add_all(
                [
                    Room(
                        owner="a",
                        key=f"room_{n:03}",
                        revision="fixture",
                        payload=fixture,
                    )
                    for n in range(207)
                ]
            )
            session.add(
                Room(owner="b", key="room_000", revision="fixture", payload=fixture)
            )
            await session.commit()
        data = []
        params = {"limit": 80}
        while True:
            resp = await c.get("/v1/profiles", params=params, headers=auth())
            assert resp.status_code == 200
            page = resp.json()
            assert len(page["items"]) <= 80
            data.extend(page["items"])
            if not page["nextAfter"]:
                break
            params["after"] = page["nextAfter"]
        assert [row["id"] for row in data] == [f"room_{n:03}" for n in range(207)]
        assert (await c.get("/v1/export", headers=auth())).json() == data
        assert (
            len((await c.get("/v1/profiles", headers=auth(other))).json()["items"]) == 1
        )
        for query in ["limit=0", "limit=101", "after=../bad"]:
            assert (
                await c.get("/v1/profiles?" + query, headers=auth())
            ).status_code == 422


@pytest.mark.asyncio
async def test_shared_quota(tmp_path):
    async with (
        server(tmp_path, shared_owner_minute=2) as (app, c),
        server(tmp_path, shared_owner_minute=2) as (replica, second),
    ):
        app.state.now = replica.state.now = lambda: 120
        results = await asyncio.gather(
            *[
                client.get("/v1/profiles", headers=auth())
                for client in (c, second, c, second)
            ]
        )
        assert sorted(r.status_code for r in results) == [200, 200, 429, 429]
        assert (await c.get("/v1/profiles", headers=auth(other))).status_code == 200
        app.state.now = lambda: 180
        assert (await c.get("/v1/profiles", headers=auth())).status_code == 200
        assert (await c.delete("/v1/me", headers=auth())).status_code == 204
        async with AsyncSession(app.state.engine) as session:
            assert await session.get(OwnerQuota, "a") is None
            await sweep(session, 240)
            assert await session.get(OwnerQuota, "b") is None


@pytest.mark.asyncio
async def test_purge_is_bounded_and_protects_active(tmp_path):
    async with server(tmp_path) as (app, c):
        app.state.now = lambda: 200
        await c.post(path, headers=auth(), json=body)
        for seconds in (1, 1, 50):
            assert (
                await c.post(
                    path + "/shares",
                    headers=auth(),
                    json=grant | {"ttlSeconds": seconds},
                )
            ).status_code == 200
        async with AsyncSession(app.state.engine) as db:
            await sweep(db, 201, batch=1)
            assert sorted((await db.scalars(select(Share.expires))).all()) == [201, 250]
            await sweep(db, 201)
            assert (await db.scalars(select(Share.expires))).all() == [250]
        app.state.now = lambda: 255
        async with app.router.lifespan_context(app):
            for _ in range(30):
                async with AsyncSession(app.state.engine) as db:
                    if await db.scalar(select(Share.id)) is None:
                        break
                await asyncio.sleep(0.05)
            else:
                pytest.fail("Lifespan cleanup did not remove expired records")


@pytest.mark.asyncio
async def test_deleting_while_issuing(tmp_path):
    async with server(tmp_path) as (app, c):
        await c.post(path, headers=auth(), json=body)
        issued, deleted = await asyncio.gather(
            c.post(path + "/shares", headers=auth(), json=grant),
            c.delete(path, headers=auth()),
        )
        assert deleted.status_code == 204
        assert issued.status_code in (200, 404)
        async with AsyncSession(app.state.engine) as db:
            assert await db.scalar(select(Share.id)) is None


@pytest.mark.asyncio
async def test_traffic_and_transport_limits(tmp_path):
    async with server(
        tmp_path, max_inflight=1, require_https=True, origins=["https://web.example"]
    ) as (_, c):
        entered, release = asyncio.Event(), asyncio.Event()

        async def request_body():
            entered.set()
            await release.wait()
            yield json.dumps(body).encode()

        blocked = asyncio.create_task(
            c.post(
                path,
                headers=auth() | {"Content-Type": "application/json"},
                content=request_body(),
            )
        )
        await asyncio.wait_for(entered.wait(), 3)
        busy = await c.get("/health")
        release.set()
        assert (await blocked).status_code == 200
        assert busy.status_code == 503 and busy.headers["retry-after"] == "1"
        assert (await c.get("http://relay.example/health")).status_code == 400
        ok = await c.get("/health", headers={"Origin": "https://web.example"})
        assert ok.headers["access-control-allow-origin"] == "https://web.example"
        assert "strict-transport-security" in ok.headers
    for origin in [
        "*",
        "null",
        "https://*.example",
        "https://test.example/path",
        "http://external.example",
    ]:
        with pytest.raises(ValueError):
            create_app(Settings(origins=[origin]))


@pytest.mark.asyncio
async def test_redacted_metrics_and_current_schema(tmp_path, caplog):
    import logging

    caplog.set_level(logging.INFO, logger="agentreach.relay")
    async with server(tmp_path) as (app, c):
        result = await c.post(path, headers=auth(), json=body)
        assert result.status_code == 200
        assert "relay status=200 headers_ms=" in caplog.text
        assert tenant not in caplog.text
        assert fixture["name"] not in caplog.text
        assert "profiles/hall" not in caplog.text
        assert app.openapi() == json.loads(Path("openapi.json").read_text())
        async with app.state.engine.begin() as conn:
            await conn.run_sync(OwnerQuota.__table__.drop)
        assert (await c.get("/health")).status_code == 503
