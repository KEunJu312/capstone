"""Hourly aggregates only: never store URLs, query strings, bodies or account IDs."""
import asyncio
import logging
from datetime import datetime, timedelta
from threading import Lock
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from app.database import SessionLocal
from app.models import ApiMetric


class MetricBuffer:
    def __init__(self):
        self.rows = {}
        self.lock = Lock()

    def add(self, method, route, status, elapsed):
        key = (datetime.utcnow().replace(minute=0, second=0, microsecond=0), method, route, status)
        with self.lock:
            row = self.rows.setdefault(key, [0, 0.0, 0.0])
            row[0] += 1
            row[1] += elapsed
            row[2] = max(row[2], elapsed)

    def flush(self):
        with self.lock:
            rows, self.rows = self.rows, {}
        if not rows:
            return
        try:
            with SessionLocal() as db:
                for (hour, method, route, status), (count, total, maximum) in rows.items():
                    statement = insert(ApiMetric).values(hour=hour, method=method, route=route,
                        status=status, count=count, total_ms=total, max_ms=maximum)
                    db.execute(statement.on_conflict_do_update(
                        index_elements=[ApiMetric.hour, ApiMetric.method, ApiMetric.route, ApiMetric.status],
                        set_={"count": ApiMetric.count + count, "total_ms": ApiMetric.total_ms + total,
                              "max_ms": func.greatest(ApiMetric.max_ms, maximum)}))
                db.commit()
        except Exception:
            # Bound outage memory; request handling never waits for the database flush.
            cutoff = datetime.utcnow() - timedelta(hours=24)
            with self.lock:
                for key, value in rows.items():
                    if key[0] >= cutoff:
                        row = self.rows.setdefault(key, [0, 0.0, 0.0])
                        row[0] += value[0]
                        row[1] += value[1]
                        row[2] = max(row[2], value[2])
            logging.getLogger("app.metrics").error("metrics_flush_failed")

    async def run(self):
        try:
            while True:
                await asyncio.sleep(30)
                await asyncio.to_thread(self.flush)
        finally:
            await asyncio.to_thread(self.flush)
