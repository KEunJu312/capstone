import pytest
import requests
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.routers import regions

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('KAKAO_REST_API_KEY', 'test-only-key')
    app = FastAPI()
    app.include_router(regions.router)
    return TestClient(app)

def provider(monkeypatch, name):
    class Response:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {'documents': [{'region_type': 'H', 'region_2depth_name': name}]}
    def get(*args, **kwargs):
        assert kwargs['timeout'] == (3, 5)
        assert kwargs['params'] == {'x': 127.1, 'y': 37.2}
        return Response()
    monkeypatch.setattr(regions.requests, 'get', get)

@pytest.mark.parametrize('name', ['강남구', '세종시', '수원시 영통구', '용인시 없는구'])
def test_unsupported_region_is_client_error(client, monkeypatch, name):
    provider(monkeypatch, name)
    response = client.get('/regions/location?latitude=37.2&longitude=127.1')
    assert response.status_code == 400
    assert '용인시' in response.json()['detail']

@pytest.mark.parametrize('name', [None, 42, [], {}, '', '   '])
def test_malformed_provider_region_is_safe_502(client, monkeypatch, name):
    provider(monkeypatch, name)
    response = client.get('/regions/location?latitude=37.2&longitude=127.1')
    assert response.status_code == 502
    assert 'test-only-key' not in response.text

@pytest.mark.parametrize('district', ['기흥구', '수지구', '처인구'])
def test_supported_district(client, monkeypatch, district):
    provider(monkeypatch, '용인시 '+district)
    response = client.get('/regions/location?latitude=37.2&longitude=127.1')
    assert response.status_code == 200
    assert response.json() == {'district': district}

@pytest.mark.parametrize('query', ['latitude=91&longitude=127', 'latitude=37&longitude=181', 'latitude=nan&longitude=127'])
def test_invalid_coordinates_do_not_call_provider(client, monkeypatch, query):
    def forbidden(*args, **kwargs): pytest.fail('Provider must not be called')
    monkeypatch.setattr(regions.requests, 'get', forbidden)
    assert client.get('/regions/location?'+query).status_code == 422

def test_provider_timeout_is_502(client, monkeypatch):
    def failed(*args, **kwargs): raise requests.Timeout('private provider details')
    monkeypatch.setattr(regions.requests, 'get', failed)
    response = client.get('/regions/location?latitude=37.2&longitude=127.1')
    assert response.status_code == 502
    assert 'private' not in response.text


@pytest.mark.parametrize('name,supported', [('용인시 기흥구', True), ('수원시 영통구', False)])
def test_diagnostic_returns_region_without_relaxing_verification(client, monkeypatch, name, supported):
    provider(monkeypatch, name)
    response = client.get('/regions/location?latitude=37.2&longitude=127.1&diagnostic=true')
    assert response.status_code == 200
    assert response.json() == {'region_name': name, 'supported': supported}
    assert client.get('/regions/location?latitude=37.2&longitude=127.1').status_code == (200 if supported else 400)
