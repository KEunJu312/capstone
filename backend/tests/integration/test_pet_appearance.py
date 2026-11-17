import pytest
from sqlalchemy.exc import IntegrityError

from app.models import PointLog, User
from app.security import create_access_token


def headers(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id)})}


def test_pet_requires_login(client):
    assert client.get("/account/pet").status_code == 401
    assert client.put("/account/pet", json={"appearance": 0}).status_code == 401


@pytest.mark.parametrize("provider", ["LOCAL", "NAVER", "KAKAO"])
def test_pet_is_private_persistent_and_does_not_change_energy(client, db_session, user_factory, provider):
    owner = user_factory(total_point=100)
    owner.login_provider = provider
    other = user_factory(email="other@example.test")
    db_session.add(PointLog(user_id=owner.id, amount=2000, description="pet test"))
    db_session.flush()
    before = client.get("/community/dragon-status").json()
    assert client.get("/account/pet", headers=headers(owner)).json() == {"appearance": None}
    for value in (0, 1, 2, 3, None):
        saved = client.put("/account/pet", headers=headers(owner), json={"appearance": value})
        assert saved.status_code == 200
        assert saved.headers["cache-control"] == "no-store"
        db_session.expire_all()
        loaded = client.get("/account/pet", headers=headers(owner))
        assert loaded.json() == {"appearance": value}
        assert loaded.headers["cache-control"] == "no-store"
        assert client.get("/account/pet", headers=headers(other)).json() == {"appearance": None}
    assert client.get("/community/dragon-status").json() == before
    assert db_session.get(User, owner.id).total_point == 100


@pytest.mark.parametrize("points,unlocked", [(0, 0), (99, 0), (100, 1), (499, 1), (500, 2), (1999, 2), (2000, 3)])
def test_pet_unlock_checked_by_server(client, db_session, user_factory, points, unlocked):
    owner = user_factory()
    db_session.add(PointLog(user_id=owner.id, amount=points, description="pet test"))
    db_session.flush()
    for value in range(4):
        result = client.put("/account/pet", headers=headers(owner), json={"appearance": value})
        assert result.status_code == (200 if value <= unlocked else 400)
    assert client.get("/account/pet", headers=headers(owner)).json() == {"appearance": unlocked}


@pytest.mark.parametrize("payload", [{}, {"appearance": -1}, {"appearance": 4}, {"appearance": True},
    {"appearance": "1"}, {"appearance": 1.5}, {"appearance": []}, {"appearance": 0, "user_id": 999}])
def test_pet_rejects_invalid_input_without_mutation(client, user_factory, payload):
    owner = user_factory()
    assert client.put("/account/pet", headers=headers(owner), json=payload).status_code == 422
    assert client.get("/account/pet", headers=headers(owner)).json() == {"appearance": None}


def test_pet_database_rejects_out_of_range(db_session, user_factory):
    owner = user_factory()
    with pytest.raises(IntegrityError), db_session.begin_nested():
        owner.pet_appearance = 4
        db_session.flush()
