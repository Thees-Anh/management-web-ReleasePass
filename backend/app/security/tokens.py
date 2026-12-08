from collections.abc import Callable
from dataclasses import dataclass
from hashlib import sha256
from time import time
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_session
from app.errors import ApiError, ErrorCode
from app.models.accounts import LoginSession, User
from app.security.policy import Action, require_system_capability

bearer = HTTPBearer(auto_error=False)
Database = Annotated[Session, Depends(get_session)]


def token_hash(token: str) -> bytes:
    return sha256(token.encode()).digest()


def auth_invalid() -> ApiError:
    return ApiError(401, ErrorCode.AUTH_INVALID, "Invalid credentials or expired session.")


@dataclass(frozen=True)
class Identity:
    user: User
    session: LoginSession


def authenticate(
    db: Database,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> Identity:
    if credentials is None:
        raise auth_invalid()
    row = db.execute(
        select(User, LoginSession)
        .join(LoginSession, LoginSession.user_id == User.id)
        .where(
            LoginSession.token_hash == token_hash(credentials.credentials),
            LoginSession.revoked_at.is_(None),
            LoginSession.expires_at > int(time()),
            User.active.is_(True),
        )
    ).one_or_none()
    if row is None:
        raise auth_invalid()
    return Identity(row[0], row[1])


Authenticated = Annotated[Identity, Depends(authenticate)]


def system_admin(action: Action) -> Callable[[Identity], User]:
    def authorize(identity: Authenticated) -> User:
        require_system_capability(identity.user, action)
        return identity.user

    return authorize


ManageUsers = Annotated[User, Depends(system_admin(Action.ADMIN_USERS))]
ManageProjects = Annotated[User, Depends(system_admin(Action.ADMIN_PROJECTS))]
ManageEnvironments = Annotated[User, Depends(system_admin(Action.ADMIN_ENVIRONMENTS))]
ManageCards = Annotated[User, Depends(system_admin(Action.ADMIN_CARDS))]
ManageQuota = Annotated[User, Depends(system_admin(Action.ADMIN_QUOTA))]
ManageReleaseControl = Annotated[User, Depends(system_admin(Action.ADMIN_RELEASE_CONTROL))]
ReadAudit = Annotated[User, Depends(system_admin(Action.ADMIN_AUDIT))]
EmergencyRevoke = Annotated[User, Depends(system_admin(Action.ADMIN_EMERGENCY_REVOKE))]
MarkUnknown = Annotated[User, Depends(system_admin(Action.ADMIN_MARK_UNKNOWN))]
