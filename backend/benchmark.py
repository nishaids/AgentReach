"""Synthetic local ASGI workload. The benchmark always uses a disposable SQLite DB."""

import asyncio
import json
import math
import os
import platform
import secrets
import sqlite3
import tempfile
import time
from collections import Counter
from pathlib import Path

import httpx

from app.db import Base
from app.main import Settings, create_app

N_REQUESTS = 400
CONCURRENCY = 8
FIXTURE = json.loads(
    (Path(__file__).resolve().parents[1] / "packages/fixtures/android.json").read_text()
)


async def measure(directory: Path, quota: int) -> dict:
    secret = secrets.token_urlsafe(32)
    app = create_app(
        Settings(
            database_url="sqlite+aiosqlite:///"
            + (directory / "bench.sqlite").as_posix(),
            owners={"benchmark": secret},
            origins=[],
            oidc=None,
            pool_size=5,
            shared_owner_minute=quota,
            per_ip_minute=2000,
            max_inflight=32,
            require_https=False,
        )
    )
    async with app.state.engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    headers = {"Authorization": "Bearer " + secret}
    durations = []
    statuses = Counter()
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="https://benchmark.invalid",
            headers=headers,
        ) as client:

            async def run(i: int, *, record: bool = True) -> None:
                started = time.perf_counter()
                if i % 10 == 0:
                    response = await client.post(
                        f"/v1/profiles/fixture{i}",
                        json={"profile": FIXTURE, "baseRevision": None},
                        headers={"Idempotency-Key": f"synthetic{i}"},
                    )
                else:
                    response = await client.get("/v1/profiles/fixture0")
                if record:
                    statuses[response.status_code] += 1
                    durations.append((time.perf_counter() - started) * 1000)
                else:
                    response.raise_for_status()

            async def worker(index: int) -> None:
                for i in range(index + 10, index + 10 + N_REQUESTS, CONCURRENCY):
                    await run(i)

            for i in range(10):
                await run(i, record=False)
            started = time.perf_counter()
            cpu_before = time.process_time()
            await asyncio.gather(*(worker(i) for i in range(CONCURRENCY)))
            elapsed = time.perf_counter() - started
            cpu = time.process_time() - cpu_before
    finally:
        await app.state.engine.dispose()
    durations.sort()
    percentiles = {
        str(p): round(durations[math.ceil(p * N_REQUESTS / 100) - 1], 3)
        for p in (50, 95, 99)
    }
    return {
        "shared_owner_minute": quota,
        "requests": N_REQUESTS,
        "concurrency": CONCURRENCY,
        "rps": round(N_REQUESTS / elapsed, 2),
        "statuses": dict(statuses),
        "failures": N_REQUESTS - statuses[200],
        "latency_ms": percentiles,
        "cpu_ms_per_op": round(cpu * 1000 / N_REQUESTS, 3),
        "db_bytes": (directory / "bench.sqlite").stat().st_size,
    }


async def main() -> None:
    print(
        json.dumps(
            {
                "python": platform.python_version(),
                "sqlite": sqlite3.sqlite_version,
                "os": platform.platform(),
                "logical_cpus": os.cpu_count(),
            }
        )
    )
    failures = 0
    for quota in (0, 2000):
        with tempfile.TemporaryDirectory() as directory:
            row = await measure(Path(directory), quota)
            print(json.dumps(row))
            failures += row["failures"]
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
