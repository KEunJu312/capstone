"""Exercise the additive migration without touching any application data."""
import importlib.util
from pathlib import Path
from datetime import datetime, timedelta, timezone
from sqlalchemy import create_engine, text
from alembic.migration import MigrationContext
from alembic.operations import Operations


def test_legacy_rejections_get_one_grace_period_and_other_rows_are_preserved():
    path=Path(__file__).parents[1]/'alembic/versions/x124_certification_deadlines.py'
    spec=importlib.util.spec_from_file_location('deadline_migration',path)
    migration=importlib.util.module_from_spec(spec);spec.loader.exec_module(migration)
    engine=create_engine('sqlite:///:memory:')
    before=datetime.now(timezone.utc).replace(tzinfo=None)
    with engine.begin() as db:
        db.execute(text('CREATE TABLE volunteer_certifications (id INTEGER PRIMARY KEY, status TEXT, content TEXT)'))
        for status in ['REJECTED','PENDING','APPROVED']:
            db.execute(text('INSERT INTO volunteer_certifications (status,content) VALUES (:status,:status)'),{'status':status})
        with Operations.context(MigrationContext.configure(db)):migration.upgrade()
        rows=db.execute(text('SELECT status,content,reviewed_at,resubmission_deadline FROM volunteer_certifications ORDER BY id')).all()
        assert all(status==content and reviewed is None for status,content,reviewed,_ in rows)
        deadline=datetime.fromisoformat(rows[0][3])
        assert before+timedelta(days=7)<=deadline<=datetime.now(timezone.utc).replace(tzinfo=None)+timedelta(days=7)
        assert rows[1][3] is None and rows[2][3] is None
    engine.dispose()
