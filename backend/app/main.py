import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.auth_protection import auth_protection
from app.core.config import settings
from app.db.migrations import run_migrations


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if settings.is_production and settings.RUN_MIGRATIONS_ON_STARTUP:
        await asyncio.to_thread(run_migrations)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    debug=settings.DEBUG,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
    max_age=600,
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next) -> Response:
    response = await call_next(request)
    auth_protection.add_security_headers(response)
    if (
        request.url.path.startswith(settings.API_V1_PREFIX)
        and not request.url.path.startswith(f"{settings.API_V1_PREFIX}/media/")
    ):
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(api_router, prefix=settings.API_V1_PREFIX)


@app.get("/", include_in_schema=False)
def root() -> dict[str, str]:
    payload = {"app": settings.APP_NAME}
    if not settings.is_production:
        payload["docs"] = "/docs"
    return payload
