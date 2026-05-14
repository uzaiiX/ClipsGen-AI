import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.config import settings
from app.routers import downloads, jobs, process, upload, ws

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── Startup: optional connectivity check (schema is managed by Alembic) ────
    try:
        from app.database import engine

        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        logger.info("Database connection OK (apply migrations with: alembic upgrade head).")
    except Exception as exc:
        logger.warning(
            "Could not connect to PostgreSQL on startup — DB features disabled. "
            "Check DATABASE_URL in .env, run `alembic upgrade head`, and ensure PostgreSQL is running. "
            f"Error: {exc}"
        )
    yield
    # ── Shutdown ──────────────────────────────────────────────────────────────


app = FastAPI(
    title="ClipsAI API",
    description="Convert long-form videos into viral short clips",
    version="0.1.0",
    lifespan=lifespan,
)

# ── CORS — allow the Next.js frontend ─────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.frontend_url,         # e.g. http://localhost:3000
        "http://localhost:3000",
        "http://localhost:3001",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────────────────
from app.routers import auth, youtube  # noqa: E402 — imported here to avoid circular import

app.include_router(auth.router)
app.include_router(youtube.router)
app.include_router(upload.router)
app.include_router(process.router)
app.include_router(jobs.router)
app.include_router(downloads.router)
app.include_router(ws.router)


@app.get("/", tags=["health"])
def health_check() -> dict:
    return {"status": "ok", "service": "clipsai-api"}
