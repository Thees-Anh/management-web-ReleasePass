import argparse
from uuid import uuid4

from sqlalchemy.orm import Session

from app.config import Settings
from app.db import make_engine
from app.services.audit import record_audit
from app.services.maintenance import set_maintenance


def main() -> None:
    parser = argparse.ArgumentParser()
    subcommands = parser.add_subparsers(dest="command", required=True)
    maintenance = subcommands.add_parser("maintenance")
    maintenance.add_argument("state", choices=["on", "off"])
    args = parser.parse_args()
    enabled = args.state == "on"
    settings = Settings()
    engine = make_engine(settings)
    try:
        with Session(engine) as session, session.begin():
            set_maintenance(session, enabled)
            record_audit(
                session,
                settings.audit_key_bytes,
                actor="system:cli",
                action="maintenance.set",
                entity_type="maintenance",
                entity_id="1",
                correlation_id=str(uuid4()),
                payload={"enabled": enabled},
            )
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
