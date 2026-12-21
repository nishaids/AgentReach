import json
import secrets
from pathlib import Path

import httpx
import pytest
import pytest_asyncio

from app.contracts import Profile
from app.db import Base
from app.main import Settings, create_app
from app.storage import ProfileFiles

pytestmark = pytest.mark.asyncio
tokens = {k: secrets.token_urlsafe(32) for k in ("a", "b")}
profile = json.loads(
    (Path(__file__).resolve().parents[2] / "packages/fixtures/android.json").read_text()
)
path = "/v1/profiles/hall"


def headers(user="a", key="sync-key-001"):
    return {"Authorization": "Bearer " + tokens.get(user, user), "Idempotency-Key": key}


def body(rev="one", base=None):
    return {"profile": profile | {"revisionId": rev}, "baseRevision": base}


@pytest_asyncio.fixture
async def api(tmp_path):
    app = create_app(
        Settings(
            database_url="sqlite+aiosqlite:///" + (tmp_path / "test.db").as_posix(),
            owners=tokens,
            origins=["https://client.example"],
        )
    )
    async with app.state.engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        yield client, app
    await app.state.engine.dispose()


async def test_sync(api):
    c, _ = api
    assert (await c.get(path)).status_code == 401
    assert (await c.get(path, headers=headers("invalid"))).status_code == 401
    for _ in range(2):
        res = await c.post(path, headers=headers(), json=body())
        assert res.status_code == 200, res.text
        assert res.json()["revisionId"] == "one"
    assert (await c.get(path, headers=headers("b"))).status_code == 404
    assert (
        await c.post(path, headers=headers(), json=body("two", "one"))
    ).status_code == 409
    assert (
        await c.post(
            path, headers=headers(key="sync-key-002"), json=body("two", "stale")
        )
    ).status_code == 409
    assert (
        await c.post(path, headers=headers(key="sync-key-002"), json=body("two", "one"))
    ).status_code == 200
    assert (
        await c.post(path, headers=headers(key="sync-key-003"), json=body("one", "two"))
    ).status_code == 409
    assert (await c.get(path, headers=headers())).json()["revisionId"] == "two"
    assert (await c.get("/v1/export", headers=headers("b"))).json() == []
    assert len((await c.get("/v1/export", headers=headers())).json()) == 1
    assert (await c.delete("/v1/me", headers=headers())).status_code == 204
    assert (await c.get(path, headers=headers())).status_code == 404


async def test_scope(api):
    c, app = api
    await c.post(path, headers=headers(), json=body())

    async def share():
        r = await c.post(
            path + "/shares",
            headers=headers(),
            json={"ttlSeconds": 60, "includeCamera": False},
        )
        assert r.status_code == 200, r.text
        d = r.json()
        return d["path"], headers(d["token"])

    url, h = await share()
    assert (await c.get(url)).status_code == 401
    assert (await c.get(url, headers=headers("b"))).status_code == 404
    view = await c.get(url, headers=h)
    assert set(view.json()) == {"screenWidthM", "distanceM", "offsetM", "isDemo"}
    assert (await c.get(path, headers=h)).status_code == 401
    assert (await c.delete(url, headers=headers("b"))).status_code == 404
    assert (await c.delete(url, headers=headers())).status_code == 204
    assert (await c.get(url, headers=h)).status_code == 404
    url, h = await share()
    app.state.now = lambda: 9999999999
    assert (await c.get(url, headers=h)).status_code == 404
    app.state.now = lambda: 1
    url, h = await share()
    assert (await c.delete(path, headers=headers())).status_code == 204
    assert (await c.get(url, headers=h)).status_code == 404


async def test_boundaries(api):
    c, app = api
    assert (await c.get("/openapi.json")).json()["paths"]
    for content in [b"%PDF-1.7", b'<svg onload="evil">', b"{}"]:
        assert (
            await c.post(path, headers=headers(), content=content)
        ).status_code == 415
    assert (
        await c.post(path, headers=headers(), json={"secret": "sensitive"})
    ).text.find("sensitive") == -1
    assert (
        await c.post(path, headers=headers(), json={"a": "b" * 40000})
    ).status_code == 413
    r = await c.get("/health", headers={"Origin": "https://evil.example"})
    assert (
        "access-control-allow-origin" not in r.headers
        and "default-src 'none'" in r.headers["content-security-policy"]
    )
    app.state.limit = 1
    assert (await c.get(path, headers=headers())).status_code == 429


async def test_storage(tmp_path):
    adapter = ProfileFiles(tmp_path)
    p = Profile.model_validate(profile)
    await adapter.write("safe", p)
    assert await adapter.read("safe") == p
    with pytest.raises(ValueError):
        await adapter.write("../escape", p)
    await adapter.delete("safe")
    with pytest.raises(FileNotFoundError):
        await adapter.read("safe")


async def test_race(api):
    import asyncio

    c, _ = api
    await c.post(path, headers=headers(), json=body())
    replies = await asyncio.gather(
        *(
            c.post(
                path,
                headers=headers(key="update-op-" + str(n)),
                json=body(str(n), "one"),
            )
            for n in range(2)
        )
    )
    assert sorted(r.status_code for r in replies) == [200, 409]


async def test_stream_and_storage_failure(api):
    c, app = api

    async def chunks():
        for _ in range(40):
            yield b" " * 1024

    r = await c.post(
        path, headers=headers() | {"Content-Type": "application/json"}, content=chunks()
    )
    assert r.status_code == 413
    async with app.state.engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    r = await c.get(path, headers=headers())
    assert r.status_code == 503 and "sqlite" not in r.text


async def test_parallel_retry(api):
    import asyncio

    c, _ = api
    await c.post(path, headers=headers(), json=body())
    results = await asyncio.gather(
        *(
            c.post(path, headers=headers(key="second-update"), json=body("two", "one"))
            for _ in range(4)
        )
    )
    assert [r.status_code for r in results] == [200] * 4


async def test_guest_link_and_redaction(api):
    c, _ = api
    await c.post(path, headers=headers(), json=body())
    issued = await c.post(
        path + "/shares",
        headers=headers(),
        json={"ttlSeconds": 300, "includeCamera": True},
    )
    grant = issued.json()
    assert grant["link"] == grant["path"] + "#" + grant["token"]
    assert grant["token"] not in grant["path"]
    guest = await c.get(grant["path"], headers=headers(grant["token"]))
    assert guest.json()["contrast"] == profile["capture"]["contrast"]
    assert all(
        key not in guest.json()
        for key in ["name", "session", "device", "notes", "revisionId"]
    )
