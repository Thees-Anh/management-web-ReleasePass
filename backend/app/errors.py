from collections.abc import Mapping
from enum import StrEnum
from http.client import responses

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse


class ErrorCode(StrEnum):
    AUTH_INVALID = "AUTH_INVALID"
    FORBIDDEN = "FORBIDDEN"
    APPROVER_MISMATCH = "APPROVER_MISMATCH"
    SELF_APPROVAL_FORBIDDEN = "SELF_APPROVAL_FORBIDDEN"
    SELF_DEPLOY_FORBIDDEN = "SELF_DEPLOY_FORBIDDEN"
    PREPARER_MISMATCH = "PREPARER_MISMATCH"
    ARTIFACT_ARCHIVED = "ARTIFACT_ARCHIVED"
    ARTIFACT_IN_USE = "ARTIFACT_IN_USE"
    PASSWORD_INVALID = "PASSWORD_INVALID"
    PROFILE_CHANGE_INVALID = "PROFILE_CHANGE_INVALID"
    VERSION_CONFLICT = "VERSION_CONFLICT"
    APPROVAL_CONSUMED = "APPROVAL_CONSUMED"
    APPROVAL_REVOKED = "APPROVAL_REVOKED"
    DEVICE_BUSY = "DEVICE_BUSY"
    VALIDATION_ERROR = "VALIDATION_ERROR"
    LOGIN_RATE_LIMITED = "LOGIN_RATE_LIMITED"
    BACKEND_UNAVAILABLE = "BACKEND_UNAVAILABLE"
    BACKUP_IN_PROGRESS = "BACKUP_IN_PROGRESS"
    IDEMPOTENCY_KEY_REQUIRED = "IDEMPOTENCY_KEY_REQUIRED"
    IDEMPOTENCY_KEY_CONFLICT = "IDEMPOTENCY_KEY_CONFLICT"
    IDEMPOTENCY_IN_PROGRESS = "IDEMPOTENCY_IN_PROGRESS"
    CHALLENGE_SESSION_MISMATCH = "CHALLENGE_SESSION_MISMATCH"
    QUOTA_INSUFFICIENT = "QUOTA_INSUFFICIENT"
    QUOTA_RECONCILIATION_REQUIRED = "QUOTA_RECONCILIATION_REQUIRED"
    GRANT_EXPIRED = "GRANT_EXPIRED"
    GRANT_CANCELLED = "GRANT_CANCELLED"
    GRANT_ALREADY_ACCEPTED = "GRANT_ALREADY_ACCEPTED"
    QUORUM_NOT_MET = "QUORUM_NOT_MET"
    APPROVAL_GROUP_INVALID = "APPROVAL_GROUP_INVALID"
    PROJECT_FROZEN = "PROJECT_FROZEN"
    COMPARISON_STALE = "COMPARISON_STALE"
    PHOTO_TOO_LARGE = "PHOTO_TOO_LARGE"
    CARD_UPGRADE_REQUIRED = "CARD_UPGRADE_REQUIRED"
    APK_TOO_LARGE = "APK_TOO_LARGE"
    APK_POLICY_MISMATCH = "APK_POLICY_MISMATCH"
    INVALID_STATE = "INVALID_STATE"
    NOT_FOUND = "NOT_FOUND"
    HTTP_ERROR = "HTTP_ERROR"


class FieldError(BaseModel):
    field: str
    message: str


class ErrorBody(BaseModel):
    code: ErrorCode
    message: str
    details: dict[str, object] = Field(default_factory=dict)
    field_errors: list[FieldError] = Field(default_factory=list)


class ErrorResponse(BaseModel):
    error: ErrorBody


class ApiError(Exception):
    def __init__(
        self,
        status: int,
        code: ErrorCode,
        message: str,
        *,
        details: dict[str, object] | None = None,
        field_errors: list[FieldError] | None = None,
        headers: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.headers = headers
        self.body = ErrorBody(
            code=code, message=message, details=details or {}, field_errors=field_errors or []
        )

    def response(self) -> JSONResponse:
        return JSONResponse(
            ErrorResponse(error=self.body).model_dump(mode="json"),
            status_code=self.status,
            headers=self.headers,
        )


async def api_error_handler(request: Request, exc: ApiError) -> JSONResponse:
    return exc.response()


async def validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    fields = []
    for error in exc.errors():
        loc = error["loc"]
        field = ".".join(map(str, loc[1:] or loc))
        message = "Field is required." if error["type"] == "missing" else "Invalid value."
        fields.append(FieldError(field=field, message=message))
    return ApiError(
        422, ErrorCode.VALIDATION_ERROR, "Request validation failed.", field_errors=fields
    ).response()


async def http_error_handler(request: Request, exc: HTTPException) -> JSONResponse:
    code = {
        401: ErrorCode.AUTH_INVALID,
        403: ErrorCode.FORBIDDEN,
        404: ErrorCode.NOT_FOUND,
        422: ErrorCode.VALIDATION_ERROR,
    }.get(exc.status_code, ErrorCode.HTTP_ERROR)
    return ApiError(
        exc.status_code,
        code,
        responses.get(exc.status_code, "HTTP request failed."),
        headers=exc.headers,
    ).response()
