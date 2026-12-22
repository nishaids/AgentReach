import asyncio
import hashlib
import json
import logging
import re
import secrets
import time
from collections import defaultdict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from typing import Annotated, Any
from urllib.parse import urlsplit

from fastapi import (
    Depends,
    FastAPI,
    Header,
    HTTPException,
    Path,
    Query,
    Request,
    Response,
    Security,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer, SecurityScopes
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import delete, select, text, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .contracts import Label, Profile, Strict
from .db import Operation, OwnerQuota, Room, Share
from .identity import AccessTokens, Issuer
from .limits import admit, cleanup

request_log = logging.getLogger("agentreach.relay")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AR_", hide_input_in_errors=True)
    database_url: str = "sqlite+aiosqlite:///./agentreach.db"
    owners: dict[str, SecretStr] = Field(default_factory=dict)
    origins: list[str] = Field(default_factory=list)
    oidc: Issuer | None = None
    max_inflight: int = Field(default=32, ge=1, le=1024)
    pool_size: int = Field(default=5, ge=1, le=100)
    per_ip_minute: int = Field(default=120, ge=1, le=100000)
    shared_owner_minute: int = Field(default=0, ge=0, le=100000)
    sweep_seconds: int = Field(default=60, ge=1, le=3600)
    require_https: bool = False


class ProfileEntry(Strict):
    id: str
    profile: Profile


class Page(Strict):
    items: list[ProfileEntry]
    nextAfter: str | None


def allowed_origin(origin: str) -> bool:
    url = urlsplit(origin)
    return bool(
        url.hostname
        and re.fullmatch(r"[a-zA-Z0-9.-]+|::1", url.hostname)
        and url.username is None
        and url.password is None
        and not url.path
        and not url.query
        and not url.fragment
        and (url.port is None or url.port > 0)
        and (
            url.scheme == "https"
            or (
                url.scheme == "http"
                and url.hostname in ("localhost", "127.0.0.1", "::1")
            )
        )
    )


class Sync(Strict):
    baseRevision: Label | None
    profile: Profile


class Ack(Strict):
    revisionId: str


class Permission(Strict):
    ttlSeconds: int = Field(ge=1, le=604800)
    includeCamera: bool


class Grant(Strict):
    link: str
    path: str
    token: str
    expiresAt: int


def digest(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


class Admission:
    """Limit active requests including body reads and slow exports."""

    def __init__(self, app: ASGIApp, capacity: int):
        self.app = app
        self.capacity = capacity
        self.active = 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        if self.active >= self.capacity:
            await Response(status_code=503, headers={"Retry-After": "1"})(
                scope, receive, send
            )
            return
        self.active += 1
        try:
            await self.app(scope, receive, send)
        finally:
            self.active -= 1


class Bounds:
    """Limit actual bytes, including streamed requests without Content-Length."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] != "POST":
            await self.app(scope, receive, send)
            return
        if (
            dict(scope["headers"]).get(b"content-type", b"").split(b";")[0].lower()
            != b"application/json"
        ):
            await Response(status_code=415)(scope, receive, send)
            return
        deadline = time.monotonic() + 10
        body = bytearray()
        while True:
            try:
                piece = await asyncio.wait_for(receive(), deadline - time.monotonic())
            except asyncio.TimeoutError:
                await Response(status_code=408)(scope, receive, send)
                return
            if piece["type"] == "http.disconnect":
                return
            if len(body) + len(piece.get("body", b"")) > 32768:
                await Response(status_code=413)(scope, receive, send)
                return
            body.extend(piece.get("body", b""))
            if not piece.get("more_body"):
                break
        sent = False

        async def replay() -> Message:
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, replay, send)


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or Settings()
    creds = {k: v.get_secret_value() for k, v in cfg.owners.items()}
    if (
        any(not re.fullmatch(r"[!-~]{32,8192}", v) for v in creds.values())
        or len(set(creds.values())) != len(creds)
        or any(not allowed_origin(o) for o in cfg.origins)
        or any(not k.strip() or k.startswith("oidc:") for k in creds)
        or (cfg.oidc is not None and creds)
    ):
        raise ValueError("Check server credentials and origin allowlist")
    authority = AccessTokens(cfg.oidc) if cfg.oidc else None
    pool_options: dict[str, Any] = {}
    if not cfg.database_url.endswith((":memory:", "sqlite+aiosqlite://")):
        pool_options.update(pool_size=cfg.pool_size, max_overflow=0, pool_timeout=3)
    if cfg.database_url.startswith("postgresql+asyncpg:"):
        pool_options["connect_args"] = {"command_timeout": 10, "timeout": 5}
    engine = create_async_engine(
        cfg.database_url, hide_parameters=True, pool_pre_ping=True, **pool_options
    )
    factory = async_sessionmaker(engine, expire_on_commit=False)

    @asynccontextmanager
    async def life(_: FastAPI) -> AsyncIterator[None]:
        purger = asyncio.create_task(cleanup(factory, app.state.now, cfg.sweep_seconds))
        try:
            yield
        finally:
            purger.cancel()
            with suppress(asyncio.CancelledError):
                await purger
            await engine.dispose()

    app = FastAPI(
        title="AgentReach profile relay",
        version="1.1",
        lifespan=life,
        docs_url=None,
        redoc_url=None,
    )
    app.state.engine = engine
    app.state.limit = cfg.per_ip_minute
    app.state.now = time.time
    app.add_middleware(Bounds)
    app.add_middleware(Admission, capacity=cfg.max_inflight)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.origins,
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
    )
    counts: dict[str, int] = defaultdict(int)
    window = int(time.monotonic() / 60)

    @app.middleware("http")
    async def secure(req: Request, call: Any) -> Response:
        nonlocal window
        started = time.perf_counter()
        tick = int(time.monotonic() / 60)
        if tick != window:
            counts.clear()
            window = tick
        ip = req.client.host if req.client else "local"
        if len(counts) >= 10000 and ip not in counts:
            ip = "overflow"
        counts[ip] += 1
        response: Response
        if cfg.require_https and req.scope["scheme"] != "https":
            response = Response(status_code=400)
        elif counts[ip] > app.state.limit:
            response = Response(status_code=429, headers={"Retry-After": "60"})
        else:
            response = await call(req)
        if cfg.require_https and req.scope["scheme"] == "https":
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        response.headers.update(
            {
                "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
            }
        )
        request_log.info(
            "relay status=%d headers_ms=%.2f",
            response.status_code,
            (time.perf_counter() - started) * 1000,
        )
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, exc: RequestValidationError) -> Response:
        return JSONResponse({"detail": "Invalid v1 request"}, 422)

    @app.exception_handler(SQLAlchemyError)
    async def unavailable(_: Request, exc: SQLAlchemyError) -> Response:
        return JSONResponse({"detail": "Storage unavailable"}, 503)

    async def db() -> AsyncIterator[AsyncSession]:
        async with factory() as session:
            yield session

    bearer = HTTPBearer(auto_error=False)

    async def token(
        auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    ) -> str:
        if not auth or len(auth.credentials) > 8192:
            raise HTTPException(401)
        return auth.credentials

    async def account(scopes: SecurityScopes, key: str = Depends(token)) -> str:
        if authority:
            user = await asyncio.to_thread(authority.owner, key, scopes.scopes)
        else:
            user = next(
                (
                    k
                    for k, v in creds.items()
                    if secrets.compare_digest(v.encode(), key.encode())
                ),
                "",
            )
            if not user:
                raise HTTPException(401)
        if cfg.shared_owner_minute:
            async with factory() as session:
                if not await admit(
                    session, user, int(app.state.now() // 60), cfg.shared_owner_minute
                ):
                    raise HTTPException(429, headers={"Retry-After": "60"})
        return user

    DB = Annotated[AsyncSession, Depends(db)]
    Reader = Annotated[str, Security(account, scopes=["profiles:read"])]
    Writer = Annotated[str, Security(account, scopes=["profiles:write"])]
    Sharer = Annotated[str, Security(account, scopes=["profiles:share"])]
    Eraser = Annotated[str, Security(account, scopes=["profiles:delete"])]
    Key = Annotated[str, Path(pattern=r"^[a-zA-Z0-9_-]{1,80}$")]

    async def lock_owner(session: AsyncSession, user: str) -> None:
        # Keep namespace erasure atomic against concurrent profile creation.
        if session.get_bind().dialect.name == "postgresql":
            await session.execute(
                text("SELECT pg_advisory_xact_lock(hashtextextended(:owner, 0))"),
                {"owner": user},
            )
        elif session.get_bind().dialect.name == "sqlite":
            await session.execute(text("BEGIN IMMEDIATE"))

    @app.get("/health")
    async def health(s: DB) -> dict[str, bool]:
        for table in (Room, Operation, Share, OwnerQuota):
            await s.execute(select(table.owner).limit(0))
        return {"ready": True}

    @app.post("/v1/profiles/{key}")
    async def sync(
        key: Key,
        data: Sync,
        s: DB,
        user: Writer,
        op: Annotated[
            str, Header(alias="Idempotency-Key", pattern=r"^[a-zA-Z0-9_-]{8,128}$")
        ],
    ) -> Ack:
        await lock_owner(s, user)
        fingerprint = digest(json.dumps([key, data.model_dump()], sort_keys=True))
        old = await s.get(Operation, (user, op))
        if old:
            if old.digest != fingerprint:
                raise HTTPException(409, "Operation reused")
            return Ack(revisionId=old.revision)
        p = data.profile
        try:
            if data.baseRevision is None:
                s.add(
                    Room(
                        owner=user,
                        key=key,
                        revision=p.revisionId,
                        payload=p.model_dump(),
                    )
                )
            else:
                changed = await s.scalar(
                    update(Room)
                    .where(
                        Room.owner == user,
                        Room.key == key,
                        Room.revision == data.baseRevision,
                    )
                    .values(revision=p.revisionId, payload=p.model_dump())
                    .returning(Room.key)
                )
                if not changed:
                    # A simultaneous identical retry may have read the pre-commit snapshot.
                    await s.rollback()
                    applied = await s.get(Operation, (user, op))
                    if applied and applied.digest == fingerprint:
                        return Ack(revisionId=applied.revision)
                    raise HTTPException(409, "Revision changed")
            s.add(
                Operation(
                    owner=user,
                    op=op,
                    key=key,
                    revision=p.revisionId,
                    digest=fingerprint,
                )
            )
            await s.commit()
        except IntegrityError:
            await s.rollback()
            existing = await s.get(Operation, (user, op))
            if not existing or existing.digest != fingerprint:
                raise HTTPException(409, "Conflicting revision") from None
        return Ack(revisionId=p.revisionId)

    @app.get("/v1/profiles/{key}")
    async def fetch(key: Key, s: DB, user: Reader) -> Profile:
        row = await s.get(Room, (user, key))
        if not row:
            raise HTTPException(404)
        return Profile.model_validate(row.payload)

    async def profile_page(user: str, after: str | None, limit: int) -> Page:
        stmt = (
            select(Room).where(Room.owner == user).order_by(Room.key).limit(limit + 1)
        )
        if after:
            stmt = stmt.where(Room.key > after)
        async with factory() as session:
            rows = (await session.scalars(stmt)).all()
        return Page(
            items=[
                ProfileEntry(id=r.key, profile=Profile.model_validate(r.payload))
                for r in rows[:limit]
            ],
            nextAfter=rows[limit - 1].key if len(rows) > limit else None,
        )

    @app.get("/v1/profiles")
    async def page(
        user: Reader,
        after: Annotated[str | None, Query(pattern=r"^[a-zA-Z0-9_-]{1,80}$")] = None,
        limit: Annotated[int, Query(ge=1, le=100)] = 50,
    ) -> Page:
        return await profile_page(user, after, limit)

    @app.get("/v1/export", response_model=list[ProfileEntry])
    async def export(user: Reader) -> StreamingResponse:
        first = await profile_page(user, None, 100)

        async def stream() -> AsyncIterator[bytes]:
            yield b"["
            batch = first
            while True:
                yield b",".join(row.model_dump_json().encode() for row in batch.items)
                if not batch.nextAfter:
                    break
                batch = await profile_page(user, batch.nextAfter, 100)
                if batch.items:
                    yield b","
            yield b"]"

        return StreamingResponse(stream(), media_type="application/json")

    @app.post("/v1/profiles/{key}/shares")
    async def issue(key: Key, policy: Permission, s: DB, user: Sharer) -> Grant:
        await lock_owner(s, user)
        row = await s.get(Room, (user, key))
        if not row:
            raise HTTPException(404)
        p = Profile.model_validate(row.payload)
        payload = p.model_dump(
            include={"screenWidthM", "distanceM", "offsetM", "isDemo"}
        )
        if policy.includeCamera and p.capture:
            payload.update(
                p.capture.model_dump(include={"contrast", "detail", "quality"})
            )
        secret = secrets.token_urlsafe(32)
        sid = secrets.token_urlsafe(18)
        expires = int(app.state.now()) + policy.ttlSeconds
        s.add(
            Share(
                id=sid,
                digest=digest(secret),
                owner=user,
                key=key,
                expires=expires,
                revoked=False,
                payload=payload,
            )
        )
        await s.commit()
        return Grant(
            path="/share/" + sid,
            link="/share/" + sid + "#" + secret,
            token=secret,
            expiresAt=expires,
        )

    @app.get("/share/{sid}")
    async def guest(sid: Key, s: DB, secret: str = Depends(token)) -> dict[str, Any]:
        grant = await s.get(Share, sid)
        if (
            not grant
            or grant.revoked
            or grant.expires <= app.state.now()
            or not secrets.compare_digest(grant.digest, digest(secret))
        ):
            raise HTTPException(404)
        return grant.payload

    @app.delete("/share/{sid}", status_code=204)
    async def revoke(sid: Key, s: DB, user: Sharer) -> Response:
        changed = await s.scalar(
            update(Share)
            .where(Share.id == sid, Share.owner == user)
            .values(revoked=True, payload={})
            .returning(Share.id)
        )
        if not changed:
            raise HTTPException(404)
        await s.commit()
        return Response(status_code=204)

    async def erase(s: AsyncSession, user: str, key: str | None = None) -> Response:
        await lock_owner(s, user)
        for model in (Room, Share, Operation):
            query = delete(model).where(model.owner == user)
            if key is not None:
                query = query.where(model.key == key)
            await s.execute(query)
        if key is None:
            await s.execute(delete(OwnerQuota).where(OwnerQuota.owner == user))
        await s.commit()
        return Response(status_code=204)

    @app.delete("/v1/profiles/{key}", status_code=204)
    async def forget(key: Key, s: DB, user: Eraser) -> Response:
        return await erase(s, user, key)

    @app.delete("/v1/me", status_code=204)
    async def forget_all(s: DB, user: Eraser) -> Response:
        return await erase(s, user)

    return app


app = create_app()
