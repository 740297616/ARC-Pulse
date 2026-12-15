"""Same-origin, read-only FastAPI service. No request path makes upstream calls."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from pulse import service
from pulse.config import enabled_regions, engine, now_utc
from pulse.query import Problem, arguments, instant

log = logging.getLogger("api")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    enabled_regions()
    db = engine()
    app.state.db = db.execution_options(isolation_level="REPEATABLE READ", postgresql_readonly=True)
    try:
        yield
    finally:
        await db.dispose()


app = FastAPI(lifespan=lifespan, openapi_url=None)


@app.get("/health/live")
async def live() -> dict[str, bool]:
    return {"live": True}


@app.get("/health/ready")
async def ready(request: Request) -> JSONResponse:
    try:
        async with AsyncSession(request.app.state.db) as db:
            ok = bool(
                await db.scalar(text("SELECT 1 FROM alembic_version WHERE version_num='0001'"))
            )
            await db.execute(
                text("SELECT 1 FROM acquisitions, revisions, publications, members, events LIMIT 0")
            )
    except (SQLAlchemyError, OSError, TimeoutError):
        ok = False
    return JSONResponse({"ready": ok}, status_code=200 if ok else 503)


@app.get("/api/v1/openapi.json")
def specification() -> FileResponse:
    path = Path("/app/openapi.json")
    if not path.exists():
        path = Path(__file__).resolve().parents[2] / "docs/openapi.json"
    return FileResponse(path, media_type="application/json")


@app.get("/api/v1/catalog", name="catalog")
@app.get("/api/v1/schedule", name="schedule")
@app.get("/api/v1/events/{event_id}", name="detail")
@app.get("/api/v1/history", name="history")
@app.get("/api/v1/statistics", name="statistics")
async def read(request: Request) -> JSONResponse:
    rid = uuid4().hex
    headers = {"Cache-Control": "no-store", "X-Request-ID": rid}
    kind = request.scope["route"].name
    status = 200
    try:
        params = arguments(kind, request.query_params)
        async with AsyncSession(request.app.state.db) as db, db.begin():
            now = now_utc()
            if kind == "catalog":
                data = await service.catalog(db)
            elif kind == "schedule":
                data = await service.schedule(db, params, now)
            elif kind == "detail":
                data = await service.detail(db, params, now, request.path_params["event_id"])
            else:
                data = await service.archive(db, params, now, kind)
        payload = {"data": data}
    except Problem as exc:
        status, payload = exc.status, {"error": exc.error}
    except (SQLAlchemyError, OSError, TimeoutError) as exc:
        log.error("read unavailable request_id=%s type=%s", rid, type(exc).__name__)
        status, payload = (
            503,
            {"error": {"code": "SERVICE_UNAVAILABLE", "message": "Temporarily unavailable."}},
        )
    except Exception as exc:
        log.error("read failed request_id=%s type=%s", rid, type(exc).__name__)
        status, payload = (
            500,
            {"error": {"code": "INTERNAL_ERROR", "message": "Unable to complete this request."}},
        )
    if status == 503:
        headers["Retry-After"] = "60"
    return JSONResponse(
        {**payload, "meta": {"request_id": rid, "server_time": instant(now_utc())}},
        status_code=status,
        headers=headers,
    )
