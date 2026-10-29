"""Rehearse the deployed d172b baseline upgrade in a disposable LOCAL database.
Run with backend/venv/bin/python scripts/check_migrations.py. No production URLs.
"""
import os
from pathlib import Path
import sys
import uuid
from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from alembic.config import Config
from alembic import command

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'backend'))
for key, value in dotenv_values(root / 'backend/.env').items():
    if value is not None:
        os.environ.setdefault(key, value)
url = make_url(os.environ['DATABASE_URL'])
if url.host == 'db':
    url = url.set(host='127.0.0.1')
if url.get_backend_name() != 'postgresql' or url.host not in ('localhost', '127.0.0.1'):
    raise RuntimeError('Only local PostgreSQL is supported')
name = 'migration_check_' + uuid.uuid4().hex
admin = create_engine(url, isolation_level='AUTOCOMMIT')
with admin.connect() as connection:
    connection.execute(text('CREATE DATABASE ' + name))
try:
    os.environ['DATABASE_URL'] = url.set(database=name).render_as_string(hide_password=False)
    os.chdir(root / 'backend')
    config = Config('alembic.ini')
    command.upgrade(config, 'd172b_priority')
    command.upgrade(config, 'head')
    command.upgrade(config, 'head')
    from app.database import Base, engine
    from app import models
    from alembic.migration import MigrationContext
    from alembic.autogenerate import compare_metadata
    try:
        with engine.connect() as connection:
            differences = compare_metadata(MigrationContext.configure(connection), Base.metadata)
            print('Remaining schema differences:', len(differences))
            assert not differences, 'Schema does not match models'
    finally:
        engine.dispose()
finally:
    with admin.connect() as connection:
        connection.execute(text('DROP DATABASE ' + name + ' WITH (FORCE)'))
    admin.dispose()
