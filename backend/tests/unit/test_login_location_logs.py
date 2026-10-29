import json
from types import SimpleNamespace
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from app.observability import install_observability, logger
from app.dependencies import get_current_admin
from app.routers import regions


def test_success_and_redirect_are_silent_but_errors_and_metrics_remain(monkeypatch):
    app = FastAPI()
    install_observability(app)
    records = []
    monkeypatch.setattr(logger, 'info', records.append)
    monkeypatch.setattr(logger, 'warning', records.append)
    monkeypatch.setattr(logger, 'error', records.append)
    @app.get('/ok')
    def ok(): return {'ok': True}
    @app.get('/redirect')
    def redirect():
        from fastapi.responses import RedirectResponse
        return RedirectResponse('/ok')
    client = TestClient(app)
    assert client.get('/ok').status_code == 200
    assert client.get('/redirect', follow_redirects=False).status_code == 307
    assert records == []
    assert client.get('/missing').status_code == 404
    assert json.loads(records[0])['status'] == 404
    app.dependency_overrides[get_current_admin] = lambda: object()
    metrics = client.get('/admin/api-metrics').json()
    assert metrics['total'] == 3
    assert metrics['success'] == 2 and metrics['failure'] == 1


def test_location_requires_dedicated_key_without_oauth_fallback(monkeypatch):
    monkeypatch.delenv('KAKAO_REST_API_KEY', raising=False)
    monkeypatch.setenv('KAKAO_CLIENT_ID', 'oauth-client')
    def forbidden(*args, **kwargs): raise AssertionError('No credentials may be sent')
    monkeypatch.setattr(regions.requests, 'get', forbidden)
    with pytest.raises(HTTPException) as error: regions.locate_region(37.28, 127.11)
    assert error.value.status_code == 503


@pytest.mark.parametrize('status', [401, 403])
def test_location_permission_error_is_actionable_and_sanitized(monkeypatch, status):
    monkeypatch.setenv('KAKAO_REST_API_KEY', 'test-only-key')
    monkeypatch.setattr(regions.requests, 'get', lambda *a, **k: SimpleNamespace(status_code=status))
    with pytest.raises(HTTPException) as error: regions.locate_region(37.28, 127.11)
    assert error.value.status_code == 503
    assert '사용 권한' in error.value.detail and 'test-only-key' not in error.value.detail


def test_giheung_coordinates_use_longitude_as_x(monkeypatch):
    monkeypatch.setenv('KAKAO_REST_API_KEY', 'test-only-key')
    def get(url, **kwargs):
        assert kwargs['params'] == {'x': 127.11, 'y': 37.28}
        assert kwargs['timeout'] == (3, 5)
        return SimpleNamespace(status_code=200, raise_for_status=lambda: None, json=lambda: {'documents': [
            {'region_type': 'H', 'region_2depth_name': '용인시 기흥구'}]})
    monkeypatch.setattr(regions.requests, 'get', get)
    assert regions.locate_region(37.28, 127.11) == {'district': '기흥구'}
