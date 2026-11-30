from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from logging import getLogger
from re import fullmatch
from uuid import uuid4

from anyio import CapacityLimiter
from fastapi import FastAPI, Request
from fastapi.concurrency import contextmanager_in_threadpool
from fastapi.exceptions import RequestValidationError
from sqlalchemy.orm import sessionmaker
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.middleware.base import RequestResponseEndpoint
from starlette.middleware.cors import CORSMiddleware
from starlette.responses import Response

from app.config import Settings
from app.db import make_engine
from app.errors import (
    ApiError,
    ErrorCode,
    ErrorResponse,
    api_error_handler,
    http_error_handler,
    validation_handler,
)
from app.services.maintenance import allow_mutation

logger = getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    engine = make_engine(settings)
    maintenance_engine = make_engine(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.mutation_slots = CapacityLimiter(5)
        try:
            yield
        finally:
            await run_in_threadpool(maintenance_engine.dispose)
            await run_in_threadpool(engine.dispose)

    app = FastAPI(
        title="ReleasePass",
        lifespan=lifespan,
        responses={
            "default": {"model": ErrorResponse, "description": "API error"},
            422: {"model": ErrorResponse, "description": "Request validation failed"},
        },
    )
    app.state.settings = settings
    app.state.session_factory = sessionmaker(engine, expire_on_commit=False)
    app.add_exception_handler(ApiError, api_error_handler)  # type: ignore[arg-type]
    app.add_exception_handler(RequestValidationError, validation_handler)  # type: ignore[arg-type]
    app.add_exception_handler(HTTPException, http_error_handler)  # type: ignore[arg-type]

    @app.middleware("http")
    async def mutation_guard(request: Request, call_next: RequestResponseEndpoint) -> Response:
        try:
            if request.method in {"GET", "HEAD", "OPTIONS"}:
                return await call_next(request)
            async with (
                request.app.state.mutation_slots,
                contextmanager_in_threadpool(allow_mutation(maintenance_engine)),
            ):
                return await call_next(request)
        except ApiError as exc:
            return exc.response()
        except Exception as exc:
            logger.error(
                "request failed correlation_id=%s type=%s",
                request.state.correlation_id,
                type(exc).__name__,
            )
            return ApiError(
                500, ErrorCode.BACKEND_UNAVAILABLE, "Backend request failed."
            ).response()

    if settings.app_env == "dev":
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
            allow_headers=["*"],
            expose_headers=["X-Correlation-ID", "Retry-After"],
        )

    @app.middleware("http")
    async def request_context(request: Request, call_next: RequestResponseEndpoint) -> Response:
        values = request.headers.getlist("X-Correlation-ID")
        if len(values) == 1 and fullmatch(r"[A-Za-z0-9._-]{1,128}", values[0]):
            correlation_id = values[0]
        else:
            correlation_id = str(uuid4())
        request.state.correlation_id = correlation_id
        response = await call_next(request)
        response.headers["X-Correlation-ID"] = correlation_id
        logger.info("request correlation_id=%s status=%s", correlation_id, response.status_code)
        return response

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
