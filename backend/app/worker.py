"""Run separately with python -m app.worker; API processes never ingest providers."""
import asyncio
import logging
from datetime import datetime
from pathlib import Path
from app.database import SessionLocal, engine
from app.services.pipeline import schedule, run_one

HEARTBEAT = Path("/tmp/moyeoyong-worker-heartbeat")


def tick():
    with SessionLocal() as db:
        schedule(db)


async def main():
    from app.runtime_permissions import verify_production_database
    verify_production_database(engine)
    last_minute = None
    while True:
        try:
            minute = datetime.utcnow().replace(second=0, microsecond=0)
            if minute != last_minute:
                await asyncio.to_thread(tick)
                last_minute = minute
            HEARTBEAT.touch()
            await asyncio.to_thread(run_one)
        except Exception as error:
            logging.getLogger("app.worker").error("worker_iteration_failed error_type=%s", type(error).__name__)
        await asyncio.sleep(5)


if __name__ == "__main__":
    import sys
    if "--health" in sys.argv:
        import time
        raise SystemExit(0 if HEARTBEAT.exists() and time.time()-HEARTBEAT.stat().st_mtime < 180 else 1)
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
