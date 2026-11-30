import json
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app.config import Settings
from app.main import create_app
from app.models.accounts import Membership, Project, Role, User
from app.services.accounts import passwords

FIXTURES = Path(__file__).parent / "fixtures" / "apk"


def test_inventory_http(database: tuple[Settings, Engine], tmp_path: Path) -> None:
    settings, engine = database
    fixtures = json.loads((FIXTURES / "fixtures.json").read_text())
    apk = fixtures[0]
    settings.apk_storage_dir = tmp_path
    settings.max_apk_bytes = max(row["size"] for row in fixtures)
    with Session(engine, expire_on_commit=False) as db, db.begin():
        hashed_password = passwords.hash("inventory-test")
        admin = User(username="admin", password_hash=hashed_password, is_admin=True)
        developer = User(username="developer", password_hash=hashed_password)
        project = Project(name="Inventory")
        db.add_all([project, admin, developer])
        db.flush()
        db.add(Membership(project_id=project.id, user_id=developer.id, role=Role.DEVELOPER))
    with TestClient(create_app(settings)) as client:

        def headers(username: str) -> dict[str, str]:
            response = client.post(
                "/auth/login", json={"username": username, "password": "inventory-test"}
            )
            assert response.status_code == 200
            return {"Authorization": f"Bearer {response.json()['token']}"}

        admin_headers = headers("admin")
        dev_headers = headers("developer")
        project_path = f"/projects/{project.id}"
        policy = client.put(
            f"{project_path}/apk-policy",
            headers=admin_headers,
            json={key: apk[key] for key in ("package_name", "certificate_sha256")},
        )
        assert policy.status_code == 200
        first = client.post(
            f"{project_path}/environments",
            headers={**admin_headers, "Idempotency-Key": "test-environment"},
            json={"name": "staging"},
        )
        assert first.status_code == 200
        env_id = first.json()["id"]
        invalid_device = client.post(
            f"/environments/{env_id}/devices",
            headers={**admin_headers, "Idempotency-Key": "test-device"},
            json={"name": "device", "serial": "phone-123"},
        )
        assert invalid_device.status_code == 422
        runner = client.post(
            "/runners",
            headers={**admin_headers, "Idempotency-Key": "test-runner"},
            json={"name": "runner"},
        )
        assert runner.status_code == 200
        runners = client.get("/runners", headers=admin_headers)
        assert runners.status_code == 200
        assert "token" not in runners.json()[0]

        def upload(key: str, content: bytes, auth: dict[str, str] = dev_headers):
            return client.post(
                f"/artifacts?project_id={project.id}",
                content=content,
                headers={
                    **auth,
                    "Content-Type": "application/octet-stream",
                    "Idempotency-Key": key,
                },
            )

        content = (FIXTURES / apk["file"]).read_bytes()
        assert upload("admin-upload", content, admin_headers).status_code == 403
        assert upload("invalid-data", b"invalid").status_code == 422
        tampered = content[:40] + bytes([content[40] ^ 1]) + content[41:]
        assert upload("tampered-apk", tampered).status_code == 422
        assert upload("oversize-apk", bytes(settings.max_apk_bytes + 1)).status_code == 413
        mismatch = upload("wrong-signer", (FIXTURES / fixtures[2]["file"]).read_bytes())
        assert mismatch.status_code == 409
        assert mismatch.json()["error"]["code"] == "APK_POLICY_MISMATCH"
        response = upload("valid-upload", content)
        assert response.status_code == 200, response.text
        artifact = response.json()
        for key in ("sha256", "certificate_sha256", "package_name", "version_code", "size"):
            assert artifact[key] == apk[key]
        assert upload("valid-upload", content).json() == artifact
        assert upload("same-digest-again", content).json() == artifact
        # Re-uploading while the stored APK is open (e.g. mid-download) must not fail.
        with (tmp_path / f"{artifact['sha256']}.apk").open("rb"):
            assert upload("upload-while-open", content).json() == artifact
        assert not list(tmp_path.glob("*.upload"))
        downloaded = client.get(f"/artifacts/{artifact['id']}/download", headers=dev_headers)
        assert downloaded.status_code == 200
        assert downloaded.content == content
