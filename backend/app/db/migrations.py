from __future__ import annotations

import logging
import os
import subprocess
import sys
from pathlib import Path

from app.core.config import settings

logger = logging.getLogger(__name__)


def run_migrations() -> None:
    """Bring the database schema up to Alembic head before serving traffic.

    Production deployments must not run new API code against an older schema,
    so the API applies pending migrations during startup unless explicitly
    disabled with RUN_MIGRATIONS_ON_STARTUP=false.
    """
    backend_dir = Path(__file__).resolve().parents[2]
    env = os.environ.copy()
    env["DATABASE_URL"] = settings.DATABASE_URL
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=backend_dir,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip()[-2000:]
        logger.error("Database migration failed (exit %s): %s", result.returncode, detail)
        raise RuntimeError("Database migration failed; refusing to start with an outdated schema")
    logger.info("Database migrations are up to date")
