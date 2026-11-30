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
from app.security.permissions import require_admin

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


def admin(identity: Annotated[Identity, Depends(authenticate)]) -> User:
    require_admin(identity.user)
    return identity.user


Authenticated = Annotated[Identity, Depends(authenticate)]
Admin = Annotated[User, Depends(admin)]
