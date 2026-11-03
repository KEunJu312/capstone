import importlib.util
from pathlib import Path

from sqlalchemy import text


spec = importlib.util.spec_from_file_location(
    'deployment_catalog', Path(__file__).resolve().parents[3] / 'scripts/deploy_ec2.py')
deployment = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deployment)


def test_deployment_object_inventory_executes_on_postgresql(db_session, monkeypatch):
    def execute(query):
        return '\n'.join(db_session.execute(text(query)).scalars())

    monkeypatch.setattr(deployment, 'sql', execute)
    actual = deployment.objects()
    expected = db_session.execute(text(
        "SELECT c.relkind::text, c.relname::text FROM pg_class c "
        "JOIN pg_namespace n ON n.oid=c.relnamespace "
        "WHERE n.nspname='public' AND c.relkind IN ('r','S')")).all()
    assert actual == {f'{kind}:{name}' for kind, name in expected}
