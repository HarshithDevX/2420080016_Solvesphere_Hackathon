"""Pickup request routes with simulated escrow, 4-digit OTP handover, dispatch, and ratings."""

import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from ..auth import get_current_user, require_roles
from ..database import get_db, to_naive_utc, utc_now_naive
from ..models import (
    MaterialRequest,
    TransactionLog,
    User,
    WasteListing,
    generate_tx_code,
)
from ..realtime import record_and_broadcast
from ..schemas import (
    AssignAgentPayload,
    MaterialRequestCreate,
    MaterialRequestRead,
    MaterialRequestStatusUpdate,
    RateRequestPayload,
)
from ..services.impact_calc import calculate_co2e_avoided
from ..services.matcher import haversine_km, score_listing

router = APIRouter(prefix="/api/requests", tags=["Requests"])

HYDERABAD_COORDS: dict[str, tuple[float, float]] = {
    "kukatpally": (17.4849, 78.4138),
    "madhapur": (17.4483, 78.3915),
    "miyapur": (17.4968, 78.3614),
    "gachibowli": (17.4401, 78.3489),
    "banjara hills": (17.4156, 78.4347),
    "uppal": (17.4018, 78.5602),
    "secunderabad": (17.4399, 78.4983),
    "kondapur": (17.4600, 78.3657),
    "hyderabad": (17.4399, 78.4983),
}


def _is_listing_owner(listing: WasteListing, user: User) -> bool:
    """Verify whether the authenticated Supplier owns the listing."""
    return listing.supplier_id == user.id or listing.supplier_name == user.name


def _is_assigned_agent(req: MaterialRequest, user: User) -> bool:
    """Verify whether the authenticated EV Agent owns or can claim this pickup."""
    if req.assigned_agent_id is not None:
        return req.assigned_agent_id == user.id
    if req.assigned_agent_name is not None:
        return req.assigned_agent_name == user.name
    # Unassigned accepted pickups are open for EcoFleet EV Agents to start & claim
    return req.status == "accepted"


def _resolve_buyer_coords(req: MaterialRequest, listing: WasteListing) -> tuple[float, float]:
    """Resolve buyer coordinates from User profile or Hyderabad locality lookup."""
    if req.buyer is not None:
        return float(req.buyer.latitude), float(req.buyer.longitude)
    loc_key = (req.buyer_locality or "").strip().lower()
    if loc_key in HYDERABAD_COORDS:
        return HYDERABAD_COORDS[loc_key]
    return float(listing.latitude), float(listing.longitude)


def _serialize_request(
    req: MaterialRequest, listing: WasteListing
) -> MaterialRequestRead:
    """Serialize a MaterialRequest joined with listing, coords, escrow, OTP & dispatch."""
    estimated_co2e = calculate_co2e_avoided(listing.material_type, req.requested_qty_kg)
    buyer_lat, buyer_lng = _resolve_buyer_coords(req, listing)
    route_km = haversine_km(
        float(listing.latitude),
        float(listing.longitude),
        buyer_lat,
        buyer_lng,
    )
    return MaterialRequestRead(
        id=req.id,
        listing_id=req.listing_id,
        listing_title=listing.title,
        material_type=listing.material_type,  # type: ignore[arg-type]
        supplier_name=listing.supplier_name,
        listing_locality=listing.locality,
        listing_quantity_kg=listing.quantity_kg,
        supplier_lat=float(listing.latitude),
        supplier_lng=float(listing.longitude),
        buyer_name=req.buyer_name,
        buyer_locality=req.buyer_locality,
        buyer_lat=buyer_lat,
        buyer_lng=buyer_lng,
        route_distance_km=route_km,
        requested_qty_kg=req.requested_qty_kg,
        message=req.message,
        status=req.status,  # type: ignore[arg-type]
        total_amount_inr=round(float(req.total_amount_inr), 2),
        platform_fee_inr=round(float(req.platform_fee_inr), 2),
        payment_method=req.payment_method,  # type: ignore[arg-type]
        payment_status=req.payment_status,  # type: ignore[arg-type]
        pickup_otp=req.pickup_otp,
        delivery_stage=req.delivery_stage,  # type: ignore[arg-type]
        assigned_agent_id=req.assigned_agent_id,
        assigned_agent_name=req.assigned_agent_name,
        quality_rating=req.quality_rating,
        quality_feedback=req.quality_feedback,
        estimated_co2e_kg=estimated_co2e,
        created_at=to_naive_utc(req.created_at),
    )


@router.get("", response_model=list[MaterialRequestRead])
def list_material_requests(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[MaterialRequestRead]:
    """Return role-scoped pickup requests joined with listing metadata, newest first."""
    query = db.query(MaterialRequest).options(
        joinedload(MaterialRequest.listing),
        joinedload(MaterialRequest.buyer),
    )

    if status_filter and status_filter.strip().lower() != "all":
        query = query.filter(MaterialRequest.status == status_filter.strip().lower())

    rows = query.order_by(
        MaterialRequest.created_at.desc(), MaterialRequest.id.desc()
    ).all()

    filtered: list[MaterialRequest] = []
    for row in rows:
        if row.listing is None:
            continue
        if current_user.role == "admin":
            filtered.append(row)
        elif current_user.role == "buyer":
            if row.buyer_id == current_user.id or row.buyer_name == current_user.name:
                filtered.append(row)
        elif current_user.role == "supplier":
            if _is_listing_owner(row.listing, current_user):
                filtered.append(row)
        elif current_user.role == "agent":
            if row.status in ("accepted", "completed") and _is_assigned_agent(
                row, current_user
            ):
                filtered.append(row)

    return [_serialize_request(row, row.listing) for row in filtered if row.listing is not None]


@router.post("", response_model=MaterialRequestRead, status_code=status.HTTP_201_CREATED)
async def create_material_request(
    payload: MaterialRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("buyer", "admin")),
) -> MaterialRequestRead:
    """Create a pickup request, place paid funds into escrow if applicable, and broadcast."""
    listing = (
        db.query(WasteListing).filter(WasteListing.id == payload.listing_id).first()
    )
    if listing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Listing {payload.listing_id} not found.",
        )

    if to_naive_utc(listing.expires_at) <= utc_now_naive():
        if listing.status == "available":
            listing.status = "expired"
            db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Listing has already expired.",
        )

    if listing.status != "available":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Listing is currently {listing.status} and unavailable for requests.",
        )

    if payload.requested_qty_kg > listing.quantity_kg:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Requested quantity ({payload.requested_qty_kg:g} kg) exceeds "
                f"available quantity ({listing.quantity_kg:g} kg)."
            ),
        )

    resolved_buyer_name = payload.buyer_name or (
        current_user.name if current_user is not None else None
    )
    resolved_buyer_locality = payload.buyer_locality or (
        current_user.locality if current_user is not None else None
    )
    if not resolved_buyer_name or not resolved_buyer_locality:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="buyer_name and buyer_locality are required when unauthenticated.",
        )

    live_pricing = score_listing(listing, listing.latitude, listing.longitude)
    effective_price = float(live_pricing["effective_price_per_kg_inr"])
    total_amount_inr = (
        round(float(payload.requested_qty_kg) * effective_price, 2)
        if effective_price > 0
        else 0.0
    )
    platform_fee_inr = (
        round(total_amount_inr * 0.05, 2) if total_amount_inr > 0 else 0.0
    )

    if total_amount_inr > 0:
        resolved_payment_method = (
            payload.payment_method
            if payload.payment_method in ("upi_demo", "wallet")
            else "upi_demo"
        )
        if resolved_payment_method == "wallet":
            if current_user is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Sign in to pay using EcoWallet balance, or choose UPI Demo Escrow.",
                )
            if current_user.wallet_balance_inr < total_amount_inr:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Insufficient EcoWallet balance (₹{current_user.wallet_balance_inr:.2f} "
                        f"available, ₹{total_amount_inr:.2f} required)."
                    ),
                )
            current_user.wallet_balance_inr = round(
                current_user.wallet_balance_inr - total_amount_inr, 2
            )
        payment_status = "escrow_held"
    else:
        resolved_payment_method = "free"
        payment_status = "not_required"

    material_request = MaterialRequest(
        listing_id=listing.id,
        buyer_id=current_user.id,
        buyer_name=resolved_buyer_name.strip(),
        buyer_locality=resolved_buyer_locality.strip(),
        requested_qty_kg=payload.requested_qty_kg,
        message=payload.message.strip(),
        status="pending",
        total_amount_inr=total_amount_inr,
        platform_fee_inr=platform_fee_inr,
        payment_method=resolved_payment_method,
        payment_status=payment_status,
        delivery_stage="requested",
    )
    db.add(material_request)
    db.flush()

    if payment_status == "escrow_held":
        db.add(
            TransactionLog(
                request_id=material_request.id,
                tx_code=generate_tx_code(db),
                tx_type="escrow_hold",
                from_party=material_request.buyer_name,
                to_party="EcoConnect Escrow",
                amount_inr=total_amount_inr,
                payment_method=resolved_payment_method,
                notes=f"Escrow hold for {listing.title} ({material_request.requested_qty_kg:g} kg)",
            )
        )

    db.commit()
    db.refresh(material_request)

    escrow_note = (
        f" • Escrow held ₹{total_amount_inr:g}" if total_amount_inr > 0 else " • Free donation"
    )
    await record_and_broadcast(
        db=db,
        event_type="request_created",
        summary=(
            f"{material_request.buyer_name} requested "
            f"{material_request.requested_qty_kg:g} kg from {listing.title}{escrow_note}"
        ),
        material_type=listing.material_type,
        quantity_kg=material_request.requested_qty_kg,
        payload={
            "request_id": material_request.id,
            "listing_id": listing.id,
            "buyer_name": material_request.buyer_name,
            "total_amount_inr": total_amount_inr,
            "payment_status": payment_status,
        },
    )

    return _serialize_request(material_request, listing)


@router.patch("/{request_id}/assign", response_model=MaterialRequestRead)
async def assign_ev_agent(
    request_id: int,
    payload: AssignAgentPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> MaterialRequestRead:
    """Admin-only route to assign an active EV Agent to an accepted delivery."""
    _ = current_user
    material_request = (
        db.query(MaterialRequest)
        .options(
            joinedload(MaterialRequest.listing).joinedload(WasteListing.supplier),
            joinedload(MaterialRequest.buyer),
        )
        .filter(MaterialRequest.id == request_id)
        .first()
    )
    if material_request is None or material_request.listing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Material request {request_id} not found.",
        )

    if material_request.status != "accepted":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"EV Agent can only be assigned to accepted pickups (currently '{material_request.status}').",
        )

    agent = (
        db.query(User)
        .filter(User.id == payload.agent_id, User.role == "agent")
        .first()
    )
    if agent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"EV Agent #{payload.agent_id} not found.",
        )
    if not agent.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"EV Agent {agent.name} is currently suspended.",
        )

    material_request.assigned_agent_id = agent.id
    material_request.assigned_agent_name = agent.name
    db.commit()
    db.refresh(material_request)

    listing = material_request.listing
    await record_and_broadcast(
        db=db,
        event_type="dispatch_updated",
        summary=f"EV Agent {agent.name} assigned to pickup #{material_request.id} ({listing.title})",
        material_type=listing.material_type,
        quantity_kg=material_request.requested_qty_kg,
        payload={
            "request_id": material_request.id,
            "listing_id": listing.id,
            "assigned_agent_id": agent.id,
            "assigned_agent_name": agent.name,
        },
    )

    return _serialize_request(material_request, listing)


@router.patch("/{request_id}/status", response_model=MaterialRequestRead)
async def update_request_status(
    request_id: int,
    payload: MaterialRequestStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MaterialRequestRead:
    """Role-enforced request & 5-stage delivery transition with OTP & escrow settlement."""
    material_request = (
        db.query(MaterialRequest)
        .options(
            joinedload(MaterialRequest.listing).joinedload(WasteListing.supplier),
            joinedload(MaterialRequest.buyer),
        )
        .filter(MaterialRequest.id == request_id)
        .first()
    )
    if material_request is None or material_request.listing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Material request {request_id} not found.",
        )

    listing = material_request.listing
    target_status = payload.status

    if target_status in ("accepted", "rejected"):
        if not (
            current_user.role == "admin"
            or (current_user.role == "supplier" and _is_listing_owner(listing, current_user))
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the listing supplier or an administrator may accept or reject pickup requests.",
            )
    elif target_status in (
        "arrived_at_supplier",
        "in_transit",
        "arrived_at_receiver",
        "otp_verified",
    ):
        if not (
            current_user.role == "admin"
            or (current_user.role == "agent" and _is_assigned_agent(material_request, current_user))
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned EV Agent or an administrator may update this delivery stage.",
            )
    else:  # completed
        if not (
            current_user.role == "admin"
            or (current_user.role == "supplier" and _is_listing_owner(listing, current_user))
            or (current_user.role == "agent" and _is_assigned_agent(material_request, current_user))
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the supplier, assigned EV Agent, or an administrator may complete delivery.",
            )

    if target_status == "accepted":
        if material_request.status in ("rejected", "completed"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot accept a request that is already {material_request.status}.",
            )
        if listing.status in ("completed", "expired"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Listing is already {listing.status}.",
            )
        if listing.status == "reserved" and material_request.status != "accepted":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Listing is already reserved by another accepted request.",
            )
        otp = material_request.pickup_otp or f"{secrets.randbelow(9000) + 1000}"
        material_request.pickup_otp = otp
        material_request.status = "accepted"
        material_request.delivery_stage = "accepted"
        listing.status = "reserved"
        event_type = "request_updated"
        summary = (
            f"Pickup accepted for {listing.title} ({material_request.buyer_name}) • Pickup OTP issued"
        )

    elif target_status == "arrived_at_supplier":
        if material_request.status != "accepted" or material_request.delivery_stage != "accepted":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Start Pickup is only valid when delivery is in 'accepted' stage.",
            )
        material_request.delivery_stage = "arrived_at_supplier"
        if current_user.role == "agent" and material_request.assigned_agent_id is None:
            material_request.assigned_agent_id = current_user.id
            material_request.assigned_agent_name = current_user.name
        event_type = "dispatch_updated"
        summary = f"EV Agent arrived at supplier for {listing.title} ({listing.locality})"

    elif target_status == "in_transit":
        if material_request.status != "accepted" or material_request.delivery_stage not in (
            "accepted",
            "arrived_at_supplier",
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Material must be accepted or collected at supplier before moving to in_transit.",
            )
        agent_name = payload.agent_name or (
            current_user.name
            if current_user.role == "agent"
            else (material_request.assigned_agent_name or "EcoFleet EV Dispatch")
        )
        material_request.delivery_stage = "in_transit"
        material_request.assigned_agent_name = agent_name.strip()
        if current_user.role == "agent" and material_request.assigned_agent_id is None:
            material_request.assigned_agent_id = current_user.id
        event_type = "dispatch_updated"
        summary = (
            f"Material collected & in transit for {listing.title} ({material_request.assigned_agent_name})"
        )

    elif target_status == "arrived_at_receiver":
        if material_request.status != "accepted" or material_request.delivery_stage != "in_transit":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Start Delivery is only valid while delivery is 'in_transit'.",
            )
        material_request.delivery_stage = "arrived_at_receiver"
        event_type = "dispatch_updated"
        summary = (
            f"EV Agent arrived at {material_request.buyer_locality} for {listing.title} — awaiting OTP"
        )

    elif target_status == "otp_verified":
        if material_request.status != "accepted" or material_request.delivery_stage not in (
            "in_transit",
            "arrived_at_receiver",
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="OTP verification is only allowed after EV arrival/transit.",
            )
        if material_request.pickup_otp:
            provided_otp = (payload.otp or "").strip()
            if provided_otp != material_request.pickup_otp:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid 4-digit Pickup OTP",
                )
        material_request.delivery_stage = "otp_verified"
        event_type = "dispatch_updated"
        summary = f"Receiver OTP verified for {listing.title} — ready to complete delivery"

    elif target_status == "rejected":
        if material_request.status == "completed":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot reject a completed exchange.",
            )
        material_request.status = "rejected"
        material_request.delivery_stage = "rejected"

        if listing.status == "reserved":
            other_accepted = (
                db.query(MaterialRequest)
                .filter(
                    MaterialRequest.listing_id == listing.id,
                    MaterialRequest.id != material_request.id,
                    MaterialRequest.status == "accepted",
                )
                .first()
            )
            if other_accepted is None:
                listing.status = "available"

        if material_request.payment_status == "escrow_held":
            material_request.payment_status = "refunded"
            buyer_user = material_request.buyer
            if buyer_user is not None and material_request.payment_method == "wallet":
                buyer_user.wallet_balance_inr = round(
                    buyer_user.wallet_balance_inr + material_request.total_amount_inr, 2
                )
            db.add(
                TransactionLog(
                    request_id=material_request.id,
                    tx_code=generate_tx_code(db),
                    tx_type="escrow_refund",
                    from_party="EcoConnect Escrow",
                    to_party=material_request.buyer_name,
                    amount_inr=material_request.total_amount_inr,
                    payment_method=material_request.payment_method,
                    notes=f"100% escrow refund for rejected request #{material_request.id}",
                )
            )

        event_type = "request_updated"
        summary = (
            f"Request declined for {listing.title} ({material_request.buyer_name})"
        )

    else:  # target_status == "completed"
        if material_request.status != "accepted":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot complete a request that is '{material_request.status}'.",
            )
        if listing.status == "expired":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot complete an expired listing.",
            )
        if material_request.pickup_otp and material_request.delivery_stage != "otp_verified":
            provided_otp = (payload.otp or "").strip()
            if provided_otp != material_request.pickup_otp:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid 4-digit Pickup OTP",
                )

        material_request.status = "completed"
        material_request.delivery_stage = "completed"
        listing.status = "completed"

        if material_request.payment_status == "escrow_held":
            material_request.payment_status = "released"
            net_payout = round(
                material_request.total_amount_inr - material_request.platform_fee_inr, 2
            )
            supplier_user = listing.supplier or (
                db.query(User)
                .filter(User.role == "supplier")
                .order_by(User.id.asc())
                .first()
            )
            if supplier_user is not None:
                supplier_user.wallet_balance_inr = round(
                    supplier_user.wallet_balance_inr + net_payout, 2
                )
            db.add(
                TransactionLog(
                    request_id=material_request.id,
                    tx_code=generate_tx_code(db),
                    tx_type="escrow_release",
                    from_party="EcoConnect Escrow",
                    to_party=listing.supplier_name,
                    amount_inr=net_payout,
                    payment_method=material_request.payment_method,
                    notes=f"OTP verified handover payout for {listing.title}",
                )
            )
            if material_request.platform_fee_inr > 0:
                db.add(
                    TransactionLog(
                        request_id=material_request.id,
                        tx_code=generate_tx_code(db),
                        tx_type="platform_fee",
                        from_party="EcoConnect Escrow",
                        to_party="EcoConnect Platform",
                        amount_inr=material_request.platform_fee_inr,
                        payment_method=material_request.payment_method,
                        notes=f"5% facilitation fee for request #{material_request.id}",
                    )
                )

        co2e = calculate_co2e_avoided(
            listing.material_type, material_request.requested_qty_kg
        )
        event_type = "exchange_completed"
        summary = (
            f"Exchange completed: {material_request.requested_qty_kg:g} kg of "
            f"{listing.title} diverted ({co2e:g} kg CO2e avoided)"
        )

    db.commit()
    db.refresh(material_request)
    db.refresh(listing)

    await record_and_broadcast(
        db=db,
        event_type=event_type,
        summary=summary,
        material_type=listing.material_type,
        quantity_kg=material_request.requested_qty_kg,
        payload={
            "request_id": material_request.id,
            "listing_id": listing.id,
            "status": material_request.status,
            "delivery_stage": material_request.delivery_stage,
            "payment_status": material_request.payment_status,
            "listing_status": listing.status,
        },
    )

    return _serialize_request(material_request, listing)


@router.post("/{request_id}/rate", response_model=MaterialRequestRead)
async def rate_completed_exchange(
    request_id: int,
    payload: RateRequestPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("buyer", "admin")),
) -> MaterialRequestRead:
    """Submit a 1-5 star quality rating for a completed exchange and update supplier trust."""
    material_request = (
        db.query(MaterialRequest)
        .options(
            joinedload(MaterialRequest.listing).joinedload(WasteListing.supplier),
            joinedload(MaterialRequest.buyer),
        )
        .filter(MaterialRequest.id == request_id)
        .first()
    )
    if material_request is None or material_request.listing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Material request {request_id} not found.",
        )

    if current_user.role == "buyer" and (
        material_request.buyer_id != current_user.id
        and material_request.buyer_name != current_user.name
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You may only rate your own completed deliveries.",
        )

    if material_request.status != "completed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only completed exchanges can be rated.",
        )

    listing = material_request.listing
    supplier_user = listing.supplier or (
        db.query(User)
        .filter(User.role == "supplier")
        .order_by(User.id.asc())
        .first()
    )

    previous_rating = material_request.quality_rating
    material_request.quality_rating = payload.rating
    material_request.quality_feedback = payload.feedback.strip()

    if supplier_user is not None:
        if previous_rating is None:
            old_count = int(supplier_user.ratings_count or 0)
            new_count = old_count + 1
            new_avg = (
                (float(supplier_user.trust_rating) * old_count) + float(payload.rating)
            ) / new_count
            supplier_user.trust_rating = round(new_avg, 2)
            supplier_user.ratings_count = new_count
        elif supplier_user.ratings_count > 0:
            count = int(supplier_user.ratings_count)
            adjusted_total = (
                (float(supplier_user.trust_rating) * count)
                - float(previous_rating)
                + float(payload.rating)
            )
            supplier_user.trust_rating = round(adjusted_total / count, 2)

    db.commit()
    db.refresh(material_request)

    await record_and_broadcast(
        db=db,
        event_type="rating_submitted",
        summary=(
            f"{material_request.buyer_name} rated {listing.title} "
            f"{payload.rating}/5 stars"
        ),
        material_type=listing.material_type,
        quantity_kg=material_request.requested_qty_kg,
        payload={
            "request_id": material_request.id,
            "listing_id": listing.id,
            "rating": payload.rating,
        },
    )

    return _serialize_request(material_request, listing)
