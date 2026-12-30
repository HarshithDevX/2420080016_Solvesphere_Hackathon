"""SQLAlchemy ORM models for EcoConnect users, listings, requests, and ledger."""

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base, utc_now_naive


class User(Base):
    """Platform participant (buyer, supplier, agent, or admin) with wallet & trust."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "role IN ('buyer', 'supplier', 'agent', 'admin')",
            name="ck_users_role",
        ),
        CheckConstraint(
            "preferred_material IS NULL OR preferred_material IN ('food_scraps', 'sawdust', 'packaging')",
            name="ck_users_preferred_material",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    role: Mapped[str] = mapped_column(String(24), default="buyer", nullable=False, index=True)
    locality: Mapped[str] = mapped_column(String(100), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    preferred_material: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    wallet_balance_inr: Mapped[float] = mapped_column(Float, default=5000.0, nullable=False)
    trust_rating: Mapped[float] = mapped_column(Float, default=4.8, nullable=False)
    ratings_count: Mapped[int] = mapped_column(Integer, default=12, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=utc_now_naive, nullable=False
    )

    listings: Mapped[list["WasteListing"]] = relationship(
        "WasteListing",
        back_populates="supplier",
    )
    requests: Mapped[list["MaterialRequest"]] = relationship(
        "MaterialRequest",
        foreign_keys="MaterialRequest.buyer_id",
        back_populates="buyer",
    )


class WasteListing(Base):
    """Surplus material listing posted by a local supplier."""

    __tablename__ = "waste_listings"
    __table_args__ = (
        CheckConstraint(
            "material_type IN ('food_scraps', 'sawdust', 'packaging')",
            name="ck_waste_listings_material_type",
        ),
        CheckConstraint(
            "status IN ('available', 'reserved', 'completed', 'expired')",
            name="ck_waste_listings_status",
        ),
        CheckConstraint(
            "pricing_mode IN ('free', 'paid')",
            name="ck_waste_listings_pricing_mode",
        ),
        CheckConstraint("quantity_kg > 0", name="ck_waste_listings_quantity_positive"),
        CheckConstraint("price_per_kg_inr >= 0", name="ck_waste_listings_price_non_negative"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    material_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    quantity_kg: Mapped[float] = mapped_column(Float, nullable=False)
    pricing_mode: Mapped[str] = mapped_column(String(16), default="free", nullable=False)
    price_per_kg_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    supplier_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    supplier_name: Mapped[str] = mapped_column(String(120), nullable=False)
    locality: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)
    condition_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default="available", nullable=False, index=True
    )
    is_demo_data: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=utc_now_naive, nullable=False
    )

    supplier: Mapped[Optional["User"]] = relationship(
        "User",
        back_populates="listings",
    )
    requests: Mapped[list["MaterialRequest"]] = relationship(
        "MaterialRequest",
        back_populates="listing",
        cascade="all, delete-orphan",
    )


class MaterialRequest(Base):
    """Pickup request with simulated escrow payment, OTP verification, dispatch & rating."""

    __tablename__ = "material_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'accepted', 'rejected', 'completed')",
            name="ck_material_requests_status",
        ),
        CheckConstraint(
            "payment_method IN ('free', 'upi_demo', 'wallet')",
            name="ck_material_requests_payment_method",
        ),
        CheckConstraint(
            "payment_status IN ('not_required', 'escrow_held', 'released', 'refunded')",
            name="ck_material_requests_payment_status",
        ),
        CheckConstraint(
            "delivery_stage IN ('requested', 'accepted', 'arrived_at_supplier', 'in_transit', 'arrived_at_receiver', 'otp_verified', 'completed', 'rejected')",
            name="ck_material_requests_delivery_stage",
        ),
        CheckConstraint(
            "requested_qty_kg > 0",
            name="ck_material_requests_requested_qty_positive",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    listing_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("waste_listings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    buyer_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    buyer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    buyer_locality: Mapped[str] = mapped_column(String(100), nullable=False)
    requested_qty_kg: Mapped[float] = mapped_column(Float, nullable=False)
    message: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default="pending", nullable=False, index=True
    )
    total_amount_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    platform_fee_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    payment_method: Mapped[str] = mapped_column(String(24), default="free", nullable=False)
    payment_status: Mapped[str] = mapped_column(
        String(24), default="not_required", nullable=False
    )
    pickup_otp: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    delivery_stage: Mapped[str] = mapped_column(
        String(24), default="requested", nullable=False, index=True
    )
    assigned_agent_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    assigned_agent_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    quality_rating: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    quality_feedback: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=utc_now_naive, nullable=False
    )

    listing: Mapped["WasteListing"] = relationship(
        "WasteListing",
        back_populates="requests",
    )
    buyer: Mapped[Optional["User"]] = relationship(
        "User",
        foreign_keys=[buyer_id],
        back_populates="requests",
    )
    assigned_agent: Mapped[Optional["User"]] = relationship(
        "User",
        foreign_keys=[assigned_agent_id],
    )


class TransactionLog(Base):
    """Escrow financial ledger entry for hold, release, fee, and refund movements."""

    __tablename__ = "transaction_logs"
    __table_args__ = (
        CheckConstraint(
            "tx_type IN ('escrow_hold', 'escrow_release', 'platform_fee', 'escrow_refund')",
            name="ck_transaction_logs_tx_type",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    request_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("material_requests.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    tx_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    tx_type: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    from_party: Mapped[str] = mapped_column(String(120), nullable=False)
    to_party: Mapped[str] = mapped_column(String(120), nullable=False)
    amount_inr: Mapped[float] = mapped_column(Float, nullable=False)
    payment_method: Mapped[str] = mapped_column(String(24), nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=utc_now_naive, nullable=False, index=True
    )


def generate_tx_code(db) -> str:
    """Generate a unique transaction code (e.g., ECO-TX-1042) safe across unflushed adds."""
    pending_codes = {
        obj.tx_code for obj in db.new if isinstance(obj, TransactionLog)
    }
    base_num = 1001 + db.query(TransactionLog).count() + len(pending_codes)
    while True:
        candidate = f"ECO-TX-{base_num}"
        if candidate not in pending_codes:
            exists = (
                db.query(TransactionLog.id)
                .filter(TransactionLog.tx_code == candidate)
                .first()
            )
            if exists is None:
                return candidate
        base_num += 1


class ActivityEvent(Base):
    """Persisted live marketplace audit and activity feed entry."""

    __tablename__ = "activity_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    material_type: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    quantity_kg: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=utc_now_naive, nullable=False, index=True
    )


def generate_tx_code(db) -> str:
    """Generate a unique transaction code (e.g., ECO-TX-1042) safe across unflushed adds."""
    pending_codes = {
        obj.tx_code for obj in db.new if isinstance(obj, TransactionLog)
    }
    base_num = 1001 + db.query(TransactionLog).count() + len(pending_codes)
    while True:
        candidate = f"ECO-TX-{base_num}"
        if candidate not in pending_codes:
            exists = (
                db.query(TransactionLog.id)
                .filter(TransactionLog.tx_code == candidate)
                .first()
            )
            if exists is None:
                return candidate
        base_num += 1
