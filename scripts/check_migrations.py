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
    command.upgrade(config, 'x124_certification_deadlines')
    from app.database import Base, engine
    # Synthetic legacy promises and attachments must survive the time-policy upgrade.
    with engine.begin() as connection:
        region_id = connection.execute(text("INSERT INTO regions (name) VALUES ('migration fixture') RETURNING id")).scalar_one()
        user_id = connection.execute(text("INSERT INTO users (region_id, login_provider, is_admin, total_point) VALUES (:region, 'LOCAL', false, 300) RETURNING id"), {'region': region_id}).scalar_one()
        volunteer_id = connection.execute(text("""INSERT INTO volunteers (title, content, location, capacity, start_date, end_date, activity_type, reward_point, user_id, region_id)
            VALUES ('legacy activity', 'original content', 'park', 1, '2026-01-01', '2026-01-02', 'OFFICIAL', 300, :user, :region) RETURNING id"""), {'user': user_id, 'region': region_id}).scalar_one()
        connection.execute(text("""INSERT INTO volunteer_certifications (volunteer_id, user_id, content, image_url, status, reward_processed)
            VALUES (:volunteer, :user, 'original report', '/uploads/synthetic-report.pdf', 'APPROVED', true)"""), {'volunteer': volunteer_id, 'user': user_id})
    command.upgrade(config, 'head')
    command.upgrade(config, 'head')
    from app import models
    from alembic.migration import MigrationContext
    from alembic.autogenerate import compare_metadata
    try:
        with engine.connect() as connection:
            legacy = connection.execute(text('SELECT reward_policy, reward_point, content, reward_spent FROM volunteers WHERE id=:id'), {'id': volunteer_id}).one()
            report = connection.execute(text('SELECT content, image_url, status, reward_processed, awarded_points FROM volunteer_certifications WHERE volunteer_id=:id'), {'id': volunteer_id}).one()
            assert tuple(legacy) == ('TIME_V2', 300, 'original content', 0)
            assert connection.execute(text('SELECT activity_type FROM volunteers WHERE id=:id'), {'id': volunteer_id}).scalar_one() == 'COMMUNITY'
            assert tuple(report) == ('original report', '/uploads/synthetic-report.pdf', 'APPROVED', True, None)
            assert connection.execute(text('SELECT total_point FROM users WHERE id=:id'), {'id': user_id}).scalar_one() == 300
            assert connection.execute(text('SELECT pet_appearance FROM users WHERE id=:id'), {'id': user_id}).scalar_one() is None
            print('Legacy rewards, balances, reports and attachment paths preserved')
            differences = compare_metadata(MigrationContext.configure(connection), Base.metadata)
            print('Remaining schema differences:', len(differences))
            assert not differences, 'Schema does not match models'
    finally:
        engine.dispose()
finally:
    with admin.connect() as connection:
        connection.execute(text('DROP DATABASE ' + name + ' WITH (FORCE)'))
    admin.dispose()
