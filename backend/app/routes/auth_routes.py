"""Authentication and role-validated portal sign-in routes for EcoConnect."""

import os

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from ..database import get_db
from ..models import User
from ..schemas import (
    AuthResponse,
    DemoLoginRequest,
    UserLogin,
    UserRead,
    UserRegister,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

DEMO_MODE_ENABLED = os.getenv("DEMO_MODE_ENABLED", "true").strip().lower() in (
    "1",
    "true",
    "yes",
)


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_user(payload: UserRegister, db: Session = Depends(get_db)) -> AuthResponse:
    """Register a Supplier or Receiver account. EV Agents and Admins require Admin approval."""
    if payload.role not in ("buyer", "supplier"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin and EV Agent accounts must be provisioned by an administrator.",
        )

    existing = (
        db.query(User)
        .filter(func.lower(User.email) == payload.email)
        .first()
    )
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
        preferred_material=payload.preferred_material,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    return AuthResponse(access_token=token, user=UserRead.model_validate(user))


@router.post("/login", response_model=AuthResponse)
def login_user(payload: UserLogin, db: Session = Depends(get_db)) -> AuthResponse:
    """Authenticate with email/password, validate portal role if given, and issue JWT."""
    user = (
        db.query(User)
        .filter(func.lower(User.email) == payload.email)
        .first()
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been suspended by an administrator.",
        )

    if payload.expected_role is not None and user.role != payload.expected_role:
        role_labels = {
            "buyer": "Receiver",
            "supplier": "Supplier",
            "agent": "EV Agent",
            "admin": "Administrator",
        }
        actual_label = role_labels.get(user.role, user.role)
        portal_label = role_labels.get(payload.expected_role, payload.expected_role)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This account is registered as a {actual_label}, not an {portal_label}.",
        )

    token = create_access_token(user)
    return AuthResponse(access_token=token, user=UserRead.model_validate(user))


@router.post("/demo-login", response_model=AuthResponse)
def demo_login(payload: DemoLoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Hackathon demonstration endpoint issuing a JWT for the seeded demo persona."""
    if not DEMO_MODE_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Hackathon demonstration login is disabled in this environment.",
        )

    user = (
        db.query(User)
        .filter(User.role == payload.role, User.is_active.is_(True))
        .order_by(User.id.asc())
        .first()
    )
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No active demo user configured for role {payload.role!r}.",
        )

    token = create_access_token(user)
    return AuthResponse(access_token=token, user=UserRead.model_validate(user))


@router.get("/me", response_model=UserRead)
def read_current_user(current_user: User = Depends(get_current_user)) -> UserRead:
    """Return the profile of the currently authenticated user."""
    return UserRead.model_validate(current_user)
