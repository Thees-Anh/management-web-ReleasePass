from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import ApiError, ErrorCode
from app.models.accounts import Membership, Role, User


def require_admin(user: User) -> None:
    if not user.is_admin:
        raise ApiError(403, ErrorCode.FORBIDDEN, "Administrator access required.")


def require_project_read(db: Session, user: User, project_id: str) -> None:
    if user.is_admin:
        return
    membership = db.scalar(
        select(Membership.user_id)
        .where(Membership.project_id == project_id, Membership.user_id == user.id)
        .limit(1)
    )
    if membership is None:
        raise ApiError(403, ErrorCode.FORBIDDEN, "Project access required.")


def require_project_role(db: Session, user: User, project_id: str, role: Role) -> None:
    if db.get(Membership, (project_id, user.id, role)) is None:
        raise ApiError(403, ErrorCode.FORBIDDEN, "Project role required.")


def hidden_resource(user: User, message: str) -> ApiError:
    if not user.is_admin:
        return ApiError(403, ErrorCode.FORBIDDEN, "Resource access required.")
    return ApiError(404, ErrorCode.NOT_FOUND, message)
