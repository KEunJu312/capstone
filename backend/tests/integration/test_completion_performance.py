"""Deterministic query-count checks; timings are local synthetic measurements."""
import ast
import json
import os
from pathlib import Path
import time
from sqlalchemy import event
from app import models
from app.routers import shop, news


def test_catalog_existing_product_reads_are_batched(db_session, monkeypatch):
    items = [dict(title=f'benchmark-{i}', description='synthetic', thumbnail='https://example.test/image.png', price=1+i) for i in range(15)]
    db_session.add_all(models.Product(name=item['title'], description='synthetic', price=100, category='COUPON', is_active=True) for item in items)
    db_session.flush()
    monkeypatch.setattr(shop, 'fetch_catalog', lambda _: items)
    # Compare the committed starting implementation on the same isolated connection.
    root = Path(__file__).resolve().parents[3]
    source = (root/'backend/tests/fixtures/catalog_before_e149664.py').read_text(encoding='utf-8')
    original = next(n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name == 'sync_coupons_logic')
    namespace = dict(vars(shop))
    exec(compile(ast.Module(body=[original],type_ignores=[]),'baseline_catalog','exec'),namespace)
    counts=[]; timings=[]; selects=[]
    def observe(conn,cursor,statement,parameters,context,executemany):
        if statement.lstrip().upper().startswith('SELECT'): selects.append(1)
    connection=db_session.connection()
    event.listen(connection,'before_cursor_execute',observe)
    try:
        for sync in (namespace['sync_coupons_logic'], shop.sync_coupons_logic):
            selects.clear(); start=time.perf_counter(); assert sync(db_session)==15
            timings.append(round((time.perf_counter()-start)*1000,3)); counts.append(len(selects))
    finally:
        event.remove(connection,'before_cursor_execute',observe)
    assert counts == [16,2]
    destination=os.getenv('PERF_REPORT')
    if destination:
        target=Path(destination).resolve()
        if not target.is_relative_to(root): raise RuntimeError('Performance output must stay in the repository')
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(json.dumps({'fixture':'15 existing synthetic products; provider mocked; isolated PostgreSQL',
            'baseline':'e149664','selects_before':counts[0],'selects_after':counts[1],
            'elapsed_ms_single_run':{'before':timings[0],'after':timings[1]},
            'limitation':'Single local run; not production latency or resident evidence.'},indent=2),encoding='utf-8')


def test_regional_analytics_queries_do_not_grow_with_region_count(db_session):
    connection=db_session.connection(); statements=[]; counts=[]
    def observe(conn,cursor,statement,parameters,context,executemany):
        if statement.lstrip().upper().startswith('SELECT'): statements.append(1)
    event.listen(connection,'before_cursor_execute',observe)
    try:
        for size in (1,20):
            db_session.add_all(models.Region(name=f'aggregate-fixture-{size}-{i}') for i in range(size)); db_session.flush()
            statements.clear(); news.regional_interests(db_session); counts.append(len(statements))
    finally:
        event.remove(connection,'before_cursor_execute',observe)
    assert counts == [7,7]
