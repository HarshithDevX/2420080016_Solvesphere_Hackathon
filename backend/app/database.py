"""Database engine, UTC naive datetime utilities, and session management."""

import os
from collections.abc import Generator
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event, inspect
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent

load_dotenv(ROOT_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env")

DEFAULT_DB_PATH = BACKEND_DIR / "ecoconnect.db"
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH.as_posix()}")

_is_sqlite = DATABASE_URL.startswith("sqlite")
_connect_args = {"check_same_thread": False} if _is_sqlite else {}

engine = create_engine(
    DATABASE_URL,
    connect_args=_connect_args,
    future=True,
)

if _is_sqlite:

    @event.listens_for(engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy ORM models."""


def utc_now_naive() -> datetime:
    """Return current UTC time as a naive datetime for consistent SQLite storage."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def to_naive_utc(dt: datetime) -> datetime:
    """Normalize an aware or naive datetime into naive UTC."""
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def to_utc_z(dt: datetime) -> str:
    """Format a datetime as ISO-8601 UTC string with a trailing 'Z'."""
    return to_naive_utc(dt).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_db() -> Generator[Session, None, None]:
    """Provide a scoped SQLAlchemy database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _schema_needs_recreation() -> bool:
    """Check if an existing SQLite schema lacks upgraded columns."""
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    if not existing_tables:
        return False

    required_columns = {
        "users": {"wallet_balance_inr", "trust_rating", "ratings_count"},
        "waste_listings": {"pricing_mode", "price_per_kg_inr"},
        "material_requests": {
            "total_amount_inr",
            "platform_fee_inr",
            "payment_method",
            "payment_status",
            "pickup_otp",
            "delivery_stage",
            "assigned_agent_name",
            "quality_rating",
            "quality_feedback",
        },
        "transaction_logs": {"tx_code", "tx_type", "amount_inr"},
    }

    for table_name, expected_cols in required_columns.items():
        if table_name not in existing_tables:
            return True
        actual_cols = {col["name"] for col in inspector.get_columns(table_name)}
        if not expected_cols.issubset(actual_cols):
            return True
    return False


def _migrate_existing_sqlite_non_destructively() -> None:
    """Apply backward-compatible SQLite column/constraint upgrades without losing rows."""
    if not _is_sqlite:
        return

    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    if not existing_tables:
        return

    if "users" in existing_tables:
        user_cols = {col["name"] for col in inspector.get_columns("users")}
        if "is_active" not in user_cols:
            with engine.begin() as conn:
                conn.exec_driver_sql(
                    "ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1"
                )

    if "material_requests" in existing_tables:
        req_cols = {col["name"] for col in inspector.get_columns("material_requests")}
        with engine.begin() as conn:
            ddl_row = conn.exec_driver_sql(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='material_requests'"
            ).fetchone()
            ddl_sql = ddl_row[0] if ddl_row else ""
            needs_req_rebuild = (
                "assigned_agent_id" not in req_cols
                or "arrived_at_supplier" not in ddl_sql
            )
            if needs_req_rebuild:
                conn.exec_driver_sql("PRAGMA foreign_keys=OFF")
                conn.exec_driver_sql(
                    "ALTER TABLE material_requests RENAME TO material_requests_legacy"
                )
                Base.metadata.tables["material_requests"].create(bind=conn)
                copy_cols = (
                    "id, listing_id, buyer_id, buyer_name, buyer_locality, "
                    "requested_qty_kg, message, status, total_amount_inr, "
                    "platform_fee_inr, payment_method, payment_status, pickup_otp, "
                    "delivery_stage, assigned_agent_name, quality_rating, "
                    "quality_feedback, created_at"
                )
                conn.exec_driver_sql(
                    f"INSERT INTO material_requests ({copy_cols}) "
                    f"SELECT {copy_cols} FROM material_requests_legacy"
                )
                conn.exec_driver_sql("DROP TABLE material_requests_legacy")
                conn.exec_driver_sql(
                    """
                    UPDATE material_requests
                    SET assigned_agent_id = (
                        SELECT id FROM users
                        WHERE users.name = material_requests.assigned_agent_name
                          AND users.role = 'agent'
                        LIMIT 1
                    )
                    WHERE assigned_agent_name IS NOT NULL AND assigned_agent_id IS NULL
                    """
                )
                conn.exec_driver_sql("PRAGMA foreign_keys=ON")


def init_db() -> None:
    """Create or cleanly migrate SQLite tables for all registered ORM models."""
    from . import models  # noqa: F401

    if _schema_needs_recreation():
        inspector = inspect(engine)
        existing_tables = inspector.get_table_names()
        with engine.begin() as conn:
            if _is_sqlite:
                conn.exec_driver_sql("PRAGMA foreign_keys=OFF")
            for table_name in existing_tables:
                conn.exec_driver_sql(f'DROP TABLE IF EXISTS "{table_name}"')
            if _is_sqlite:
                conn.exec_driver_sql("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(bind=engine)
    _migrate_existing_sqlite_non_destructively()
