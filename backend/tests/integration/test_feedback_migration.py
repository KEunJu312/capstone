import importlib.util
from pathlib import Path
import uuid
import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError


@pytest.mark.parametrize("duplicate", [False, True])
def test_mission_migration_preserves_data_and_enforces_unique_date(db_session, duplicate):
    connection = db_session.connection()
    schema = "mission_test_" + uuid.uuid4().hex
    connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    previous = connection.execute(text('SHOW search_path')).scalar()
    connection.execute(text(f'SET LOCAL search_path TO "{schema}"'))
    connection.execute(text('CREATE TABLE daily_missions (id integer PRIMARY KEY, mission_date varchar NOT NULL)'))
    connection.execute(text("INSERT INTO daily_missions VALUES (1, '2026-10-27')"))
    if duplicate:
        connection.execute(text("INSERT INTO daily_missions VALUES (2, '2026-10-27')"))
    spec = importlib.util.spec_from_file_location('mission_migration', Path(__file__).parents[2] / 'alembic/versions/j710_mission_date_unique.py')
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    migration.op = Operations(MigrationContext.configure(connection))
    try:
        if duplicate:
            with pytest.raises(RuntimeError, match='duplicate'): migration.upgrade()
            assert connection.execute(text('SELECT count(*) FROM daily_missions')).scalar() == 2
        else:
            migration.upgrade()
            with pytest.raises(IntegrityError), connection.begin_nested():
                connection.execute(text("INSERT INTO daily_missions VALUES (2, '2026-10-27')"))
            migration.downgrade()
            connection.execute(text("INSERT INTO daily_missions VALUES (2, '2026-10-27')"))
    finally:
        connection.execute(text('SELECT set_config(\'search_path\', :path, true)'), {'path': previous})
        connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
