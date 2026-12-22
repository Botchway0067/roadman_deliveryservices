from __future__ import annotations

import logging
import signal
import threading

from sqlalchemy import text

from app.core.config import settings
from app.db.session import SessionLocal
from app.models import (  # noqa: F401  # complete mapper registry before first query
    delivery,
    device_token,
    ledger,
    order,
    order_request,
    payment,
    product,
    rider,
    user,
    vendor,
)
from app.services.dispatch_service import process_due_dispatches


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("roadman.dispatch-worker")
ADVISORY_LOCK_KEY = 731_904_221
_stop = threading.Event()


def _request_stop(signum, frame) -> None:
    _stop.set()


def run() -> None:
    signal.signal(signal.SIGINT, _request_stop)
    signal.signal(signal.SIGTERM, _request_stop)
    while not _stop.is_set():
        with SessionLocal() as db:
            lock_held = False
            try:
                if db.get_bind().dialect.name == "postgresql":
                    lock_held = bool(db.execute(
                        text("SELECT pg_try_advisory_lock(:key)"),
                        {"key": ADVISORY_LOCK_KEY},
                    ).scalar())
                    if not lock_held:
                        _stop.wait(settings.DISPATCH_WORKER_INTERVAL_SECONDS)
                        continue
                processed = process_due_dispatches(db)
                if processed:
                    logger.info("Processed %s dispatch transitions", processed)
            except Exception:
                db.rollback()
                logger.exception("Dispatch cycle failed")
            finally:
                if lock_held:
                    db.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": ADVISORY_LOCK_KEY})
                    db.commit()
        _stop.wait(settings.DISPATCH_WORKER_INTERVAL_SECONDS)


if __name__ == "__main__":
    run()
