import os
import requests

BASE_URL = os.getenv(
    "TEST_API_BASE_URL",
    "http://127.0.0.1:18000"
).rstrip("/")


def test_root_endpoint_returns_success():
    response = requests.get(f"{BASE_URL}/", timeout=10)

    assert response.status_code == 200

    data = response.json()

    assert isinstance(data, dict)
    assert "message" in data


def test_regions_endpoint_returns_a_list():
    response = requests.get(f"{BASE_URL}/regions", timeout=10)

    assert response.status_code == 200

    data = response.json()

    assert isinstance(data, list)


def test_giheung_gu_is_registered():
    response = requests.get(f"{BASE_URL}/regions", timeout=10)

    assert response.status_code == 200

    data = response.json()

    assert any(
        "기흥구" in region.get("name", "")
        for region in data
    ), f"기흥구 데이터가 없습니다. 현재 반환값: {data}"