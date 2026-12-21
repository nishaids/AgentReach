import hashlib
import json
import secrets
import time
from collections import defaultdict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Header, HTTPException, Path, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import delete, select, text, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .contracts import Label, Profile, Strict
from .db import Operation, Room, Share


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AR_")
    database_url: str = "sqlite+aiosqlite:///./agentreach.db"
    owners: dict[str, SecretStr] = Field(default_factory=dict)
    origins: list[str] = Field(default_factory=list)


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
        body = bytearray()
        while True:
            piece = await receive()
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
        any(len(v) < 32 or not v.isascii() for v in creds.values())
        or len(set(creds.values())) != len(creds)
        or "*" in cfg.origins
    ):
        raise ValueError("Check server credentials and origin allowlist")
    engine = create_async_engine(cfg.database_url, hide_parameters=True)
    factory = async_sessionmaker(engine, expire_on_commit=False)

    @asynccontextmanager
    async def life(_: FastAPI) -> AsyncIterator[None]:
        yield
        await engine.dispose()

    app = FastAPI(
        title="AgentReach profile relay",
        version="1.0",
        lifespan=life,
        docs_url=None,
        redoc_url=None,
    )
    app.state.engine = engine
    app.state.limit = 120
    app.state.now = time.time
    app.add_middleware(Bounds)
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
        tick = int(time.monotonic() / 60)
        if tick != window:
            counts.clear()
            window = tick
        ip = req.client.host if req.client else "local"
        if len(counts) >= 10000 and ip not in counts:
            ip = "overflow"
        counts[ip] += 1
        response: Response
        if counts[ip] > app.state.limit:
            response = Response(status_code=429, headers={"Retry-After": "60"})
        else:
            response = await call(req)
        response.headers.update(
            {
                "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
            }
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

    def token(
        auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    ) -> str:
        if not auth:
            raise HTTPException(401)
        return auth.credentials

    def account(key: str = Depends(token)) -> str:
        for name, value in creds.items():
            if secrets.compare_digest(value.encode(), key.encode()):
                return name
        raise HTTPException(401)

    DB = Annotated[AsyncSession, Depends(db)]
    Owner = Annotated[str, Depends(account)]
    Key = Annotated[str, Path(pattern=r"^[a-zA-Z0-9_-]{1,80}$")]

    @app.get("/health")
    async def health(s: DB) -> dict[str, bool]:
        await s.execute(text("select 1 from profiles limit 1"))
        return {"ready": True}

    @app.post("/v1/profiles/{key}")
    async def sync(
        key: Key,
        data: Sync,
        s: DB,
        user: Owner,
        op: Annotated[
            str, Header(alias="Idempotency-Key", pattern=r"^[a-zA-Z0-9_-]{8,128}$")
        ],
    ) -> Ack:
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
    async def fetch(key: Key, s: DB, user: Owner) -> Profile:
        row = await s.get(Room, (user, key))
        if not row:
            raise HTTPException(404)
        return Profile.model_validate(row.payload)

    @app.get("/v1/export")
    async def export(s: DB, user: Owner) -> list[dict[str, Any]]:
        return [
            {"id": r.key, "profile": r.payload}
            for r in await s.scalars(select(Room).where(Room.owner == user))
        ]

    @app.post("/v1/profiles/{key}/shares")
    async def issue(key: Key, policy: Permission, s: DB, user: Owner) -> Grant:
        row = await s.get(Room, (user, key), with_for_update=True)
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
    async def revoke(sid: Key, s: DB, user: Owner) -> Response:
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
        for model in (Room, Share, Operation):
            query = delete(model).where(model.owner == user)
            if key is not None:
                query = query.where(model.key == key)
            await s.execute(query)
        await s.commit()
        return Response(status_code=204)

    @app.delete("/v1/profiles/{key}", status_code=204)
    async def forget(key: Key, s: DB, user: Owner) -> Response:
        return await erase(s, user, key)

    @app.delete("/v1/me", status_code=204)
    async def forget_all(s: DB, user: Owner) -> Response:
        return await erase(s, user)

    return app


app = create_app()
