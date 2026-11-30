from collections.abc import Iterator
from re import sub

from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from app.config import Settings
from app.main import create_app


def api_routes(routes: list) -> Iterator[APIRoute]:
    for route in routes:
        if isinstance(route, APIRoute):
            yield route
        elif hasattr(route, "original_router"):
            yield from api_routes(route.original_router.routes)


def test_all_backend_routes_require_authentication(database: tuple[Settings, Engine]) -> None:
    app = create_app(database[0])
    public = {("GET", "/health"), ("POST", "/auth/login")}
    registered = set()
    with TestClient(app) as client:
        for route in api_routes(app.routes):
            for method in route.methods:
                name = (method, route.path)
                assert name not in registered, name
                registered.add(name)
                if name in public:
                    continue
                url = sub(r"\{[^}]+\}", "11111111-1111-4111-8111-111111111111", route.path)
                response = client.request(method, url)
                assert response.status_code == 401, (method, url, response.text)
                assert response.json()["error"]["code"] == "AUTH_INVALID"
    assert public <= registered and len(registered) >= 80


def test_required_mutations_publish_idempotency_header() -> None:
    paths = create_app().openapi()["paths"]
    assert paths["/runner/jobs/{deployment_id}/commit"]["post"]["security"] == [
        {"HTTPBearer": [], "APIKeyHeader": []}
    ]
    locations = [
        ("post", "/projects/{project_id}/environments"),
        ("post", "/environments/{environment_id}/devices"),
        ("post", "/runners"),
        ("post", "/runners/{runner_id}/disable"),
        ("post", "/runners/{runner_id}/rotate-token"),
        ("post", "/artifacts"),
        ("post", "/release-requests"),
        ("put", "/release-requests/{request_id}"),
        ("post", "/rollback-requests"),
        ("post", "/v2/release-requests"),
        ("put", "/v2/release-requests/{request_id}"),
        ("post", "/v2/rollback-requests"),
        ("post", "/approvals/{approval_id}/revocation-challenges"),
        ("post", "/signing-challenges/{challenge_id}/complete"),
        ("post", "/signing-challenges/{challenge_id}/quota-reconcile"),
        ("post", "/deployments/prepare"),
        ("post", "/v2/deployments/prepare"),
        ("post", "/runner/jobs/{deployment_id}/commit"),
        ("post", "/runner/jobs/{deployment_id}/report"),
        ("put", "/projects/{project_id}/approval-policy"),
        ("put", "/me/profile"),
        ("put", "/me/profile/photo"),
        ("post", "/quota-grants/{grant_id}/cancel"),
        ("post", "/quota-grants/{grant_id}/claim"),
        ("post", "/quota-grants/{grant_id}/complete"),
        ("post", "/quota-reconciliation/confirm"),
    ]
    locations += [
        ("post", "/release-requests/{request_id}/" + suffix)
        for suffix in (
            "submit",
            "withdraw",
            "reject",
            "resubmit",
            "signing-challenges",
            "verification-tests",
        )
    ]
    locations += [
        ("post", "/cards/{card_id}/" + suffix)
        for suffix in ("receipt-archives", "revocation-sync", "pin-events", "quota-grants")
    ]
    locations += [("post", "/projects/{project_id}/" + suffix) for suffix in ("freeze", "unfreeze")]
    locations.append(("post", "/v2/release-requests/{request_id}/signing-challenges"))
    for method, route in locations:
        assert any(
            param["in"] == "header" and param["name"] == "Idempotency-Key"
            for param in paths[route][method]["parameters"]
        ), (method, route)
