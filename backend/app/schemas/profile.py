from typing import Annotated, Literal, Self

from pydantic import Field, StringConstraints, model_validator

from app.models.cards import ProfileChangeStatus
from app.schemas.accounts import Input, Name
from app.schemas.inventory import Digest, ExpectedVersion, View

PhotoType = Literal["image/jpeg", "image/png"]
ProfileText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]


class ProfileFields(Input):
    display_name: Name
    email: Annotated[str, StringConstraints(strip_whitespace=True, max_length=254)] | None
    department: ProfileText | None
    job_title: ProfileText | None


class ProfileInput(ProfileFields, ExpectedVersion):
    pass


class ProfilePhotoInput(Input):
    content_type: PhotoType
    data_base64: Annotated[
        str, Field(min_length=1, json_schema_extra={"contentEncoding": "base64"})
    ]


class ProfileChangeInput(Input):
    fields: ProfileFields | None = None
    photo: ProfilePhotoInput | None = None

    @model_validator(mode="after")
    def require_change(self) -> Self:
        if self.fields is None and self.photo is None:
            raise ValueError("Supply profile fields or a photo.")
        return self


class ProfilePhotoDigest(View):
    content_type: PhotoType
    sha256: Digest


class ProfileChangeContent(View):
    fields: ProfileFields | None
    photo: ProfilePhotoDigest | None


class ProfileChangeDescriptor(View):
    domain: Literal["releasepass.profile_change.v1"] = "releasepass.profile_change.v1"
    card_id: str
    key_version: int
    content_hash: Digest
    nonce: str
    expires_at: int
    owner_user_id: str


class ProfileChangeView(ProfileChangeContent):
    id: str
    card_id: str
    created_by: str
    content_hash: Digest
    status: ProfileChangeStatus
    expires_at: int
    completed_at: int | None
    descriptor: ProfileChangeDescriptor
    descriptor_hash: Digest
