"""Refuse privileged application DB credentials in production."""
import os
from sqlalchemy import text


def validate_runtime_role(connection):
    flags = connection.execute(text("""
        SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls,
               has_database_privilege(current_user, current_database(), 'CREATE'),
               has_schema_privilege(current_user, 'public', 'CREATE')
        FROM pg_roles WHERE rolname = current_user
    """)).one()
    if any(flags):
        raise RuntimeError("Production API requires an unprivileged DB role; use separate migration credentials")


def verify_production_database(engine):
    if os.getenv('APP_ENV') == 'production':
        with engine.connect() as connection:
            validate_runtime_role(connection)
