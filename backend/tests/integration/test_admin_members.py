from app.security import create_access_token
import pytest


def headers(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id)})}


@pytest.mark.parametrize("role", ["RESIDENT", "MODERATOR", "COORDINATOR", "SUPPORT", "ANALYST", "SHOP_MANAGER"])
def test_member_directory_requires_full_admin(client, db_session, user_factory, role):
    user = user_factory(); user.staff_role = role; db_session.commit()
    assert client.get("/users/admin/members").status_code == 401
    assert client.get("/users/admin/members", headers=headers(user)).status_code == 403


def test_member_directory_search_pagination_and_safe_fields(client, db_session, user_factory):
    admin = user_factory(email="admin@example.test", is_admin=True)
    residents = [user_factory(email=f"directory-{i}@example.test", nickname=f"목록점검{i}") for i in range(3)]
    residents[1].login_provider = "KAKAO"; residents[1].email = None
    residents[2].login_provider = "NAVER"; residents[2].phone_number = "+821012345678"
    db_session.commit()
    response = client.get("/users/admin/members?search=목록점검&limit=2", headers=headers(admin))
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    data = response.json(); assert data["total"] == 3
    assert [x["id"] for x in data["items"]] == [residents[2].id, residents[1].id]
    assert data["items"][0]["phone_number"] == "+821012345678"
    assert data["items"][1]["email"] is None
    assert data["items"][1]["nickname"] == "목록점검1"
    expected = {"id", "nickname", "email", "profile_image_url", "phone_number", "country", "region_name", "login_provider", "role", "created_at", "total_point", "email_verified", "phone_verified", "residence_valid"}
    assert set(data["items"][0]) == expected
    second = client.get("/users/admin/members?search=목록점검&limit=2&page=2", headers=headers(admin)).json()
    assert [x["id"] for x in second["items"]] == [residents[0].id]
    for search in ["DIRECTORY-0@EXAMPLE.TEST", "directory-0"]:
        assert client.get("/users/admin/members", params={"search": search}, headers=headers(admin)).json()["total"] == 1
    for search in ["%", "_", "없는 회원"]:
        assert client.get("/users/admin/members", params={"search": search}, headers=headers(admin)).json()["total"] == 0


@pytest.mark.parametrize("params", [{"page": 0}, {"limit": 0}, {"limit": 51}, {"search": "x" * 101}])
def test_member_directory_validates_query(client, user_factory, params):
    admin = user_factory(is_admin=True)
    assert client.get("/users/admin/members", params=params, headers=headers(admin)).status_code == 422
