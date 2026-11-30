import json
import time
from collections.abc import Mapping
from typing import Any

from sqlalchemy.orm import Session

from app.models.foundation import AuditEvent
from app.security.crypto import decrypt, encrypt


def _context(event: AuditEvent) -> bytes:
    return json.dumps(
        [
            "releasepass.audit.v1",
            event.actor,
            event.action,
            event.entity_type,
            event.entity_id,
            event.project_id,
            event.correlation_id,
            event.created_at,
        ]
    ).encode()


def record_audit(
    session: Session,
    key: bytes,
    *,
    actor: str,
    action: str,
    entity_type: str,
    entity_id: str,
    correlation_id: str,
    payload: Mapping[str, object],
    project_id: str | None = None,
) -> None:
    """Write explicitly selected business fields in the caller's transaction."""
    event = AuditEvent(
        actor=actor,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        project_id=project_id,
        correlation_id=correlation_id,
        created_at=int(time.time()),
    )
    event.payload = encrypt(key, json.dumps(dict(payload)).encode(), _context(event))
    session.add(event)


def read_audit_payload(event: AuditEvent, key: bytes) -> dict[str, Any]:
    payload: dict[str, Any] = json.loads(decrypt(key, event.payload, _context(event)))
    return payload
