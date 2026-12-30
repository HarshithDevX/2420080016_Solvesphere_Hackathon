"""Admin-only user directory, onboarding, and role/account moderation routes."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..auth import hash_password, require_roles
from ..database import get_db
from ..models import User
from ..realtime import record_and_broadcast
from ..schemas import (
    AdminUserCreate,
    AdminUserModerationUpdate,
    LedgerUserSummary,
)

router = APIRouter(prefix="/api/admin", tags=["Admin Users"])


@router.get("/users", response_model=list[LedgerUserSummary])
def list_platform_users(
    role: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> list[LedgerUserSummary]:
    """Return all registered platform accounts for Admin dispatch and moderation."""
    _ = current_user
    query = db.query(User)
    if role and role.strip().lower() != "all":
        query = query.filter(User.role == role.strip().lower())
    users = query.order_by(User.id.asc()).all()
    return [LedgerUserSummary.model_validate(u) for u in users]


@router.post(
    "/users",
    response_model=LedgerUserSummary,
    status_code=status.HTTP_201_CREATED,
)
async def create_managed_user(
    payload: AdminUserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> LedgerUserSummary:
    """Provision an approved EV Agent, Admin, Supplier, or Receiver user."""
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        name=payload.name.strip(),
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        locality=payload.locality.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        wallet_balance_inr=0.0 if payload.role == "admin" else 2000.0,
        trust_rating=5.0,
        ratings_count=0,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    await record_and_broadcast(
        db=db,
        event_type="user_moderated",
        summary=(
            f"Admin {current_user.name} provisioned {user.role.upper()} account: {user.name}"
        ),
        payload={"user_id": user.id, "role": user.role},
    )

    return LedgerUserSummary.model_validate(user)


@router.patch("/users/{user_id}", response_model=LedgerUserSummary)
async def moderate_user(
    user_id: int,
    payload: AdminUserModerationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> LedgerUserSummary:
    """Update a user's role assignment or active/suspended status (Admin only)."""
    target = db.query(User).filter(User.id == user_id).first()
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User {user_id} not found.",
        )

    if target.id == current_user.id:
        if payload.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot suspend their own active session.",
            )
        if payload.role is not None and payload.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot remove their own admin role.",
            )

    changes: list[str] = []
    if payload.role is not None and payload.role != target.role:
        changes.append(f"role {target.role} -> {payload.role}")
        target.role = payload.role
    if payload.is_active is not None and payload.is_active != target.is_active:
        changes.append("reactivated" if payload.is_active else "suspended")
        target.is_active = payload.is_active

    if not changes:
        return LedgerUserSummary.model_validate(target)

    db.commit()
    db.refresh(target)

    await record_and_broadcast(
        db=db,
        event_type="user_moderated",
        summary=f"Admin updated {target.name}: {', '.join(changes)}",
        payload={
            "user_id": target.id,
            "role": target.role,
            "is_active": target.is_active,
        },
    )

    return LedgerUserSummary.model_validate(target)
