from collections import defaultdict
from dataclasses import replace
from hmac import digest
from time import time
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert

from app.errors import ApiError, ErrorCode
from app.models.accounts import LoginSession, Membership, Project, Role, User
from app.models.cards import Card, CardStatus, Profile
from app.schemas.accounts import (
    Credentials,
    LoginResult,
    MembershipInput,
    MembershipView,
    MemberView,
    MeView,
    PasswordChange,
    ProjectAccessView,
    ProjectInput,
    ProjectView,
    UserDetail,
    UserState,
    UserView,
)
from app.security.policy import (
    project_access,
    project_capabilities,
    require_account_state_change,
    require_project_read,
    system_capabilities,
)
from app.security.tokens import Authenticated, Database, ManageProjects, ManageUsers
from app.services.accounts import audit, change_password, login, passwords
from app.services.idempotency import Idempotency, require_idempotency

router = APIRouter()


@router.post("/auth/login")
def log_in(db: Database, request: Request, body: Credentials) -> LoginResult:
    return login(db, request, body)


@router.post("/auth/change-password", status_code=204)
def update_password(
    db: Database,
    request: Request,
    identity: Authenticated,
    body: PasswordChange,
    key: Annotated[Idempotency, Depends(require_idempotency)],
) -> Response:
    def operation() -> Response:
        change_password(db, request, identity, body)
        return Response(status_code=204)

    # Keep the persisted fingerprint resistant to offline password guessing.
    fingerprint = digest(key.settings.audit_key_bytes, key.raw_body_hash or b"", "sha256")
    return replace(key, raw_body_hash=fingerprint).execute(
        f"user:{identity.user.id}", fingerprint, operation
    )


@router.post("/auth/logout", status_code=204)
def log_out(db: Database, request: Request, identity: Authenticated) -> Response:
    session = db.get_one(LoginSession, identity.session.id, with_for_update=True)
    session.revoked_at = int(time())
    audit(db, request, identity.user.id, "auth.logout", "session", session.id)
    db.commit()
    return Response(status_code=204)


@router.get("/me")
def me(db: Database, identity: Authenticated) -> MeView:
    user = identity.user
    rows = db.execute(
        select(Project.id, Project.name, Membership.role)
        .outerjoin(
            Membership, (Membership.project_id == Project.id) & (Membership.user_id == user.id)
        )
        .where(project_access(user))
        .order_by(Project.name, Project.id, Membership.role)
    )
    memberships = []
    roles_by_project: dict[tuple[str, str], list[Role]] = defaultdict(list)
    for project_id, name, role in rows:
        roles = roles_by_project[project_id, name]
        if role is not None:
            roles.append(role)
            memberships.append(MembershipView(project_id=project_id, project_name=name, role=role))
    return MeView(
        **UserView.model_validate(user).model_dump(),
        memberships=memberships,
        projects=[
            ProjectAccessView(
                project_id=project_id,
                project_name=name,
                roles=roles,
                capabilities=project_capabilities(user, roles),
            )
            for (project_id, name), roles in roles_by_project.items()
        ],
        system_capabilities=system_capabilities(user),
    )


@router.get("/users")
def list_users(
    db: Database,
    admin: ManageUsers,
    query: str | None = None,
    active: bool | None = None,
    limit: Annotated[int | None, Query(ge=1, le=100)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[UserView]:
    statement = select(User).order_by(User.username)
    if query:
        statement = statement.where(User.username.icontains(query, autoescape=True))
    if active is not None:
        statement = statement.where(User.active == active)
    return [
        UserView.model_validate(user) for user in db.scalars(statement.limit(limit).offset(offset))
    ]


@router.get("/users/{user_id}")
def user_detail(db: Database, admin: ManageUsers, user_id: str) -> UserDetail:
    user = db.get(User, user_id)
    if user is None:
        raise ApiError(404, ErrorCode.NOT_FOUND, "User not found.")
    rows = db.execute(
        select(Project.id, Project.name, Membership.role)
        .join(Membership, Membership.project_id == Project.id)
        .where(Membership.user_id == user_id)
        .order_by(Project.name, Project.id, Membership.role)
    )
    has_active_card = db.scalar(
        select(
            select(Card.id)
            .where(Card.owner_id == user_id, Card.status == CardStatus.ACTIVE)
            .exists()
        )
    )
    return UserDetail(
        **UserView.model_validate(user).model_dump(),
        memberships=[
            MembershipView(project_id=project_id, project_name=name, role=role)
            for project_id, name, role in rows
        ],
        has_active_card=bool(has_active_card),
    )


@router.post("/users")
def create_user(db: Database, admin: ManageUsers, request: Request, body: Credentials) -> UserView:
    user = db.scalar(
        insert(User)
        .values(
            username=body.username, password_hash=passwords.hash(body.password.get_secret_value())
        )
        .on_conflict_do_nothing(index_elements=[User.username])
        .returning(User)
    )
    if user is None:
        raise ApiError(409, ErrorCode.INVALID_STATE, "Username already exists.")
    audit(db, request, admin.id, "user.create", "user", user.id)
    db.commit()
    return UserView.model_validate(user)


@router.post("/users/{user_id}/state")
def set_user_state(
    db: Database,
    admin: ManageUsers,
    request: Request,
    user_id: str,
    body: UserState,
) -> UserView:
    require_account_state_change(admin, user_id, body.active)
    user = db.get(User, user_id, with_for_update=True)
    if user is None:
        raise ApiError(404, ErrorCode.NOT_FOUND, "User not found.")
    user.active = body.active
    if not body.active:
        db.execute(
            update(LoginSession)
            .where(LoginSession.user_id == user_id, LoginSession.revoked_at.is_(None))
            .values(revoked_at=int(time()))
        )
    audit(db, request, admin.id, "user.state", "user", user_id, payload={"active": body.active})
    db.commit()
    return UserView.model_validate(user)


@router.get("/projects")
def list_projects(db: Database, identity: Authenticated) -> list[ProjectView]:
    query = select(Project).where(project_access(identity.user)).order_by(Project.name, Project.id)
    return [ProjectView.model_validate(project) for project in db.scalars(query)]


@router.post("/projects")
def create_project(
    db: Database,
    admin: ManageProjects,
    request: Request,
    body: ProjectInput,
) -> ProjectView:
    project = Project(name=body.name)
    db.add(project)
    db.flush()
    audit(db, request, admin.id, "project.create", "project", project.id, project.id)
    db.commit()
    return ProjectView.model_validate(project)


def project_or_404(db: Database, project_id: str, *, lock: bool = False) -> Project:
    project = db.get(Project, project_id, with_for_update=lock)
    if project is None:
        raise ApiError(404, ErrorCode.NOT_FOUND, "Project not found.")
    return project


@router.get("/projects/{project_id}/members")
def list_members(db: Database, identity: Authenticated, project_id: str) -> list[MemberView]:
    require_project_read(db, identity.user, project_id)
    project_or_404(db, project_id)
    rows = db.execute(
        select(User, Membership.role, Profile.display_name)
        .join(Membership, Membership.user_id == User.id)
        .outerjoin(Profile, Profile.user_id == User.id)
        .where(Membership.project_id == project_id, User.active.is_(True))
        .order_by(User.username, Membership.role)
    )
    members: dict[str, list[Role]] = defaultdict(list)
    metadata = {}
    for user, role, display_name in rows:
        metadata[user.id] = (user.username, display_name)
        members[user.id].append(role)
    return [
        MemberView(
            id=user_id,
            username=metadata[user_id][0],
            display_name=metadata[user_id][1],
            roles=roles,
        )
        for user_id, roles in members.items()
    ]


@router.post("/projects/{project_id}/members")
def add_member(
    db: Database,
    admin: ManageProjects,
    request: Request,
    project_id: str,
    body: MembershipInput,
) -> MemberView:
    project_or_404(db, project_id, lock=True)
    user = db.get(User, body.user_id, with_for_update=True)
    if user is None:
        raise ApiError(404, ErrorCode.NOT_FOUND, "User not found.")
    key = (project_id, user.id, body.role)
    if db.get(Membership, key) is not None:
        raise ApiError(409, ErrorCode.INVALID_STATE, "Membership already exists.")
    db.add(Membership(project_id=project_id, user_id=user.id, role=body.role))
    roles = list(
        db.scalars(
            select(Membership.role)
            .where(Membership.project_id == project_id, Membership.user_id == user.id)
            .order_by(Membership.role)
        )
    )
    audit(
        db,
        request,
        admin.id,
        "membership.add",
        "membership",
        user.id,
        project_id,
        {"role": body.role},
    )
    db.commit()
    return MemberView(id=user.id, username=user.username, roles=roles)


@router.delete("/projects/{project_id}/members/{user_id}/{role}", status_code=204)
def remove_member(
    db: Database,
    admin: ManageProjects,
    request: Request,
    project_id: str,
    user_id: str,
    role: Role,
) -> Response:
    project_or_404(db, project_id, lock=True)
    membership = db.get(Membership, (project_id, user_id, role))
    if membership is None:
        raise ApiError(404, ErrorCode.NOT_FOUND, "Membership not found.")
    db.get_one(User, user_id, with_for_update=True)
    db.delete(membership)
    audit(
        db,
        request,
        admin.id,
        "membership.remove",
        "membership",
        user_id,
        project_id,
        {"role": role},
    )
    db.commit()
    return Response(status_code=204)
