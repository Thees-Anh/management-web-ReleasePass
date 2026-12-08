from time import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, update
from sqlalchemy.orm import Session

from app.config import Settings
from app.errors import ApiError
from app.main import create_app
from app.models.accounts import LoginSession, Project, User
from app.security.policy import Action, require_capability
from app.services.accounts import passwords


@pytest.fixture
def client(database: tuple[Settings, Engine]):
    settings, engine = database
    with Session(engine) as db, db.begin():
        password_hash = passwords.hash("test-password")
        db.add_all(
            [
                User(username="admin", is_admin=True, password_hash=password_hash),
                User(username="developer", password_hash=password_hash),
            ]
        )
    with TestClient(create_app(settings)) as test_client:
        yield test_client


def sign_in(client: TestClient, username: str) -> dict[str, str]:
    response = client.post("/auth/login", json={"username": username, "password": "test-password"})
    assert response.status_code == 200, response.text
    assert response.json()["expires_at"] > int(time())
    return {"Authorization": "Bearer " + response.json()["token"]}


def test_login_rate_limit(client: TestClient):
    for _ in range(5):
        response = client.post("/auth/login", json={"username": "developer", "password": "bad"})
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "AUTH_INVALID"
    response = client.post("/auth/login", json={"username": "developer", "password": "bad"})
    assert response.status_code == 429
    assert 0 < int(response.headers["Retry-After"]) <= 900


def test_expired_session_and_logout(client: TestClient, database: tuple[Settings, Engine]):
    headers = sign_in(client, "developer")
    assert client.get("/me", headers=headers).status_code == 200
    assert client.post("/auth/logout", headers=headers).status_code == 204
    assert client.get("/me", headers=headers).status_code == 401
    headers = sign_in(client, "developer")
    with database[1].begin() as connection:
        connection.execute(update(LoginSession).values(expires_at=0))
    assert client.get("/me", headers=headers).status_code == 401


def test_admin_user_state_and_session_revocation(client: TestClient):
    admin = sign_in(client, "admin")
    developer = sign_in(client, "developer")
    second_session = sign_in(client, "developer")
    assert client.get("/users", headers=developer).status_code == 403
    admin_id = client.get("/me", headers=admin).json()["id"]
    developer_id = client.get("/me", headers=developer).json()["id"]
    assert (
        client.post(f"/users/{admin_id}/state", headers=admin, json={"active": False}).status_code
        == 409
    )
    for active in (False, True):
        response = client.post(
            f"/users/{developer_id}/state", headers=admin, json={"active": active}
        )
        assert response.status_code == 200
        assert response.json()["active"] is active
        for headers in (developer, second_session):
            assert client.get("/me", headers=headers).status_code == 401


def test_project_permissions(client: TestClient, database: tuple[Settings, Engine]):
    admin = sign_in(client, "admin")
    developer = sign_in(client, "developer")
    response = client.post("/projects", headers=admin, json={"name": "Private Project"})
    assert response.status_code == 200
    project_id = response.json()["id"]
    path = f"/projects/{project_id}/members"
    assert client.get(path, headers=developer).status_code == 403
    assert client.get(path, headers=admin).json() == []
    assert client.get("/me", headers=admin).json()["memberships"] == []
    with Session(database[1]) as db:
        user = db.scalar(select(User).where(User.username == "admin"))
        assert user is not None
        assert db.get(Project, project_id) is not None
        with pytest.raises(ApiError) as error:
            require_capability(db, user, project_id, Action.ARTIFACT_UPLOAD)
        assert error.value.body.code.value == "FORBIDDEN"
    developer_id = client.get("/me", headers=developer).json()["id"]
    for role in ("OPERATOR", "AUDITOR", "ADMIN"):
        response = client.post(path, headers=admin, json={"user_id": developer_id, "role": role})
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert client.get(path, headers=admin).json() == []
    for role in ("DEVELOPER", "APPROVER"):
        response = client.post(path, headers=admin, json={"user_id": developer_id, "role": role})
        assert response.status_code == 200
    assert client.get(path, headers=developer).json()[0]["roles"] == ["DEVELOPER", "APPROVER"]
    assert client.delete(f"{path}/{developer_id}/DEVELOPER", headers=admin).status_code == 204
    assert client.get(path, headers=developer).json()[0]["roles"] == ["APPROVER"]
