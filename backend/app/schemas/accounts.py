from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints

from app.models.accounts import Role
from app.security.policy import Action

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Credentials(Input):
    username: Name
    password: SecretStr = Field(min_length=1, max_length=1024)


class PasswordChange(Input):
    current_password: SecretStr = Field(min_length=1, max_length=1024)
    new_password: SecretStr = Field(min_length=10, max_length=1024)


class LoginResult(BaseModel):
    token: str
    expires_at: int


class UserView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    username: str
    active: bool
    is_admin: bool


class UserState(Input):
    active: bool


class ProjectInput(Input):
    name: Name


class ProjectView(ProjectInput):
    model_config = ConfigDict(from_attributes=True)

    id: str


class MembershipInput(Input):
    user_id: str
    role: Role


class MembershipView(BaseModel):
    project_id: str
    project_name: str
    role: Role


class MemberView(BaseModel):
    id: str
    username: str
    display_name: str | None = None
    roles: list[Role]


class ProjectAccessView(BaseModel):
    project_id: str
    project_name: str
    roles: list[Role]
    capabilities: list[Action]


class MeView(UserView):
    memberships: list[MembershipView]
    projects: list[ProjectAccessView]
    system_capabilities: list[Action]


class UserDetail(UserView):
    memberships: list[MembershipView]
    has_active_card: bool
