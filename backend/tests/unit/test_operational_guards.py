import requests
from app.request_limits import RequestLimiter

def test_limiter_expiry_capacity_and_separate_buckets():
    now=[0]; limiter=RequestLimiter(capacity=2,clock=lambda:now[0])
    assert limiter.check(('ip','auth'),1)==0
    assert limiter.check(('ip','auth'),1)==60
    assert limiter.check(('ip','upload'),1)==0
    assert limiter.check(('other','auth'),1)>0
    now[0]=61
    assert limiter.check(('other','auth'),1)==0
    assert len(limiter.buckets)==1

def test_news_network_retries_bounded(monkeypatch):
    from app.services import news
    calls,sleeps=[],[]
    def failed():
        calls.append(1);raise requests.Timeout('secret')
    monkeypatch.setattr(news,'collect_news',failed);monkeypatch.setattr(news.time,'sleep',sleeps.append)
    assert news.scheduled_collect_news()['status']=='failed'
    assert len(calls)==3 and sleeps==[1,2]

def test_news_invalid_payload_does_not_retry(monkeypatch):
    from app.services import news
    calls=[]
    def failed():
        calls.append(1);raise ValueError('invalid')
    monkeypatch.setattr(news,'collect_news',failed)
    assert news.scheduled_collect_news()['status']=='failed'
    assert len(calls)==1

def test_catalog_timeout_becomes_safe_gateway_error(monkeypatch):
    import pytest
    from fastapi import HTTPException
    from app.routers.shop import fetch_catalog
    def failed(*args,**kwargs): raise requests.Timeout('provider secret')
    monkeypatch.setattr(requests,'get',failed)
    with pytest.raises(HTTPException) as error: fetch_catalog(0)
    assert error.value.status_code==502
    assert 'secret' not in error.value.detail


def test_exception_log_has_frames_without_message_or_locals(monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.observability import install_observability, logger
    app=FastAPI();install_observability(app)
    records=[]
    monkeypatch.setattr(logger,'error',records.append)
    @app.get('/fail')
    def fail(): raise RuntimeError('private-token')
    response=TestClient(app).get('/fail')
    assert response.status_code==500
    assert 'private-token' not in response.text+str(records)
    assert '"function": "fail"' in records[0]
    assert response.headers['cache-control']=='no-store'


def test_catalog_background_work_runs_off_event_loop(monkeypatch):
    import asyncio
    import threading
    from app import main
    caller=threading.get_ident();workers=[]
    def sync(): workers.append(threading.get_ident())
    async def stop(_): raise asyncio.CancelledError()
    monkeypatch.setattr(main,'sync_catalog_once',sync)
    monkeypatch.setattr(main.asyncio,'sleep',stop)
    async def run():
        try: await main.periodic_sync_task()
        except asyncio.CancelledError: pass
    asyncio.run(run())
    assert len(workers)==1 and workers[0]!=caller


def test_startup_after_eight_schedules_news_catchup(monkeypatch):
    import asyncio
    from datetime import datetime
    from app import main
    jobs=[]
    class Clock:
        @classmethod
        def now(cls,tz): return datetime(2026,10,27,9,tzinfo=tz)
    class Scheduler:
        def __init__(self,**kwargs): pass
        def add_job(self,fn,*args,**kwargs): jobs.append(kwargs.get('id'))
        def start(self): pass
        def shutdown(self): pass
    monkeypatch.setattr(main,'datetime',Clock)
    monkeypatch.setattr(main,'BackgroundScheduler',Scheduler)
    monkeypatch.delenv('CATALOG_SYNC_ENABLED',raising=False)
    async def run():
        async with main.lifespan(main.app): pass
    asyncio.run(run())
    assert 'news_catchup' in jobs and 'daily_news' in jobs

def test_missing_signing_key_fails_before_serving():
    import os
    import subprocess
    import sys
    result=subprocess.run([sys.executable,'-c','import app.security'],
        env={**os.environ,'SECRET_KEY':''},capture_output=True,text=True)
    assert result.returncode!=0
    assert 'SECRET_KEY must be configured' in result.stderr


def test_production_cannot_bootstrap_schema():
    import os
    import subprocess
    import sys
    result=subprocess.run([sys.executable,'-c','import app.main'],
        env={**os.environ,'APP_ENV':'production','DB_AUTO_CREATE':'1'},capture_output=True,text=True)
    assert result.returncode!=0
    assert 'DB_AUTO_CREATE is forbidden' in result.stderr
