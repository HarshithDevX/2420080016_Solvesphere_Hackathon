"""Waste listing, spoilage pricing, Milk-Run cluster, and quick-template routes."""

from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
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
    ClusterClaimRequest,
    ClusterClaimResponse,
    MilkRunClusterRead,
    QuickTemplateItem,
    QuickTemplatesResponse,
    WasteListingCreate,
    WasteListingRead,
    WasteListingUpdate,
)
from ..services.clusterer import build_milk_run_clusters
from ..services.impact_calc import calculate_co2e_avoided
from ..services.matcher import score_listing

router = APIRouter(prefix="/api/listings", tags=["Listings"])

DEFAULT_CLOSING_TEMPLATES = [
    {
        "id": "preset-coffee-scraps",
        "title": "Closing-Time Coffee & Peel Scraps",
        "material_type": "food_scraps",
        "quantity_kg": 20.0,
        "pricing_mode": "free",
        "price_per_kg_inr": 0.0,
        "expiry_hours": 4.0,
        "condition_notes": "Clean organic cafe closing scraps in sealed food-grade bins.",
        "source": "Demo Preset",
    },
    {
        "id": "preset-woodshop-sawdust",
        "title": "Evening Woodshop Sawdust Sacks",
        "material_type": "sawdust",
        "quantity_kg": 35.0,
        "pricing_mode": "paid",
        "price_per_kg_inr": 5.0,
        "expiry_hours": 168.0,
        "condition_notes": "Dry untreated wood planer shavings packed in woven sacks.",
        "source": "Demo Preset",
    },
    {
        "id": "preset-retail-cartons",
        "title": "Flattened Retail Cartons",
        "material_type": "packaging",
        "quantity_kg": 25.0,
        "pricing_mode": "paid",
        "price_per_kg_inr": 9.0,
        "expiry_hours": 120.0,
        "condition_notes": "Clean flattened corrugated shipping cartons ready for reuse.",
        "source": "Demo Preset",
    },
]


def _serialize_listing(
    listing: WasteListing,
    buyer_lat: float,
    buyer_lng: float,
    preferred_material: Optional[str] = None,
) -> WasteListingRead:
    """Enrich a WasteListing ORM row with dynamic expiry, auto-drop pricing, and score."""
    metrics = score_listing(
        listing=listing,
        buyer_lat=buyer_lat,
        buyer_lng=buyer_lng,
        preferred_material=preferred_material,
    )
    supplier_rating = (
        round(float(listing.supplier.trust_rating), 2)
        if listing.supplier is not None
        else 4.8
    )

    return WasteListingRead(
        id=listing.id,
        title=listing.title,
        material_type=listing.material_type,  # type: ignore[arg-type]
        quantity_kg=listing.quantity_kg,
        pricing_mode=listing.pricing_mode,  # type: ignore[arg-type]
        price_per_kg_inr=round(float(listing.price_per_kg_inr), 2),
        base_price_per_kg_inr=metrics["base_price_per_kg_inr"],
        effective_price_per_kg_inr=metrics["effective_price_per_kg_inr"],
        discount_percent=metrics["discount_percent"],
        pricing_tier=metrics["pricing_tier"],  # type: ignore[arg-type]
        supplier_name=listing.supplier_name,
        supplier_trust_rating=supplier_rating,
        locality=listing.locality,
        latitude=listing.latitude,
        longitude=listing.longitude,
        expires_at=to_naive_utc(listing.expires_at),
        condition_notes=listing.condition_notes,
        status=listing.status,  # type: ignore[arg-type]
        is_demo_data=listing.is_demo_data,
        created_at=to_naive_utc(listing.created_at),
        distance_km=metrics["distance_km"],
        hours_remaining=metrics["hours_remaining"],
        urgency_level=metrics["urgency_level"],  # type: ignore[arg-type]
        match_score=metrics["match_score"],
        match_reason=metrics["match_reason"],
        estimated_co2e_kg=metrics["estimated_co2e_kg"],
    )


@router.get("", response_model=list[WasteListingRead])
def list_waste_listings(
    material: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    status_filter: str = Query(default="available", alias="status"),
    buyer_lat: float = Query(default=17.4849, ge=-90.0, le=90.0),
    buyer_lng: float = Query(default=78.4138, ge=-180.0, le=180.0),
    max_distance_km: Optional[float] = Query(default=None, gt=0.0),
    preferred_material: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("buyer", "supplier", "admin")),
) -> list[WasteListingRead]:
    """Return role-scoped listings filtered, scored, and sorted descending by match_score."""
    query = db.query(WasteListing).options(joinedload(WasteListing.supplier))

    normalized_status = status_filter.strip().lower()

    if current_user.role == "buyer":
        if normalized_status and normalized_status != "available":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Receivers may only browse available marketplace listings.",
            )
        query = query.filter(WasteListing.status == "available")
    elif current_user.role == "supplier":
        query = query.filter(
            or_(
                WasteListing.supplier_id == current_user.id,
                WasteListing.supplier_name == current_user.name,
            )
        )
        if normalized_status and normalized_status != "all":
            query = query.filter(WasteListing.status == normalized_status)
    else:
        if normalized_status and normalized_status != "all":
            query = query.filter(WasteListing.status == normalized_status)

    if material and material.strip().lower() != "all":
        query = query.filter(WasteListing.material_type == material.strip().lower())

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                WasteListing.title.ilike(pattern),
                WasteListing.locality.ilike(pattern),
                WasteListing.supplier_name.ilike(pattern),
                WasteListing.condition_notes.ilike(pattern),
            )
        )

    rows = query.all()
    normalized_pref = (
        preferred_material.strip().lower()
        if preferred_material and preferred_material.strip().lower() != "all"
        else None
    )

    enriched = [
        _serialize_listing(
            listing=row,
            buyer_lat=buyer_lat,
            buyer_lng=buyer_lng,
            preferred_material=normalized_pref,
        )
        for row in rows
    ]

    if max_distance_km is not None and normalized_status != "all":
        enriched = [item for item in enriched if item.distance_km <= max_distance_km]

    enriched.sort(
        key=lambda item: (-item.match_score, item.distance_km, item.hours_remaining)
    )
    return enriched


@router.get("/clusters", response_model=list[MilkRunClusterRead])
def get_milk_run_clusters(
    buyer_lat: float = Query(default=17.4849, ge=-90.0, le=90.0),
    buyer_lng: float = Query(default=78.4138, ge=-180.0, le=180.0),
    radius_km: float = Query(default=3.5, gt=0.2, le=25.0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("buyer", "admin")),
) -> list[MilkRunClusterRead]:
    """Return multi-stop Milk-Run pooling clusters of nearby available listings."""
    _ = current_user
    rows = (
        db.query(WasteListing)
        .options(joinedload(WasteListing.supplier))
        .filter(WasteListing.status == "available")
        .all()
    )
    enriched = [
        _serialize_listing(listing=row, buyer_lat=buyer_lat, buyer_lng=buyer_lng)
        for row in rows
    ]
    clusters = build_milk_run_clusters(
        enriched_listings=enriched,
        buyer_lat=buyer_lat,
        buyer_lng=buyer_lng,
        radius_km=radius_km,
    )
    return [MilkRunClusterRead(**cluster) for cluster in clusters]


@router.post(
    "/clusters/claim",
    response_model=ClusterClaimResponse,
    status_code=status.HTTP_201_CREATED,
)
async def claim_milk_run_cluster(
    payload: ClusterClaimRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("buyer", "admin")),
) -> ClusterClaimResponse:
    """Atomically reserve/request every stop in a Milk-Run cluster in one EV trip."""
    unique_ids = list(dict.fromkeys(payload.listing_ids))
    if len(unique_ids) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select at least 2 distinct listings to claim a Milk-Run cluster.",
        )

    listings_by_id = {
        row.id: row
        for row in db.query(WasteListing)
        .filter(WasteListing.id.in_(unique_ids))
        .all()
    }
    if len(listings_by_id) != len(unique_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more listings in this cluster no longer exist.",
        )

    now = utc_now_naive()
    ordered_listings: list[WasteListing] = []
    for lid in unique_ids:
        item = listings_by_id[lid]
        if to_naive_utc(item.expires_at) <= now:
            if item.status == "available":
                item.status = "expired"
                db.commit()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Listing '{item.title}' has expired.",
            )
        if item.status != "available":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Listing '{item.title}' is currently {item.status}.",
            )
        ordered_listings.append(item)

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

    stop_pricing: list[tuple[WasteListing, float, float]] = []
    total_amount_inr = 0.0
    total_kg = 0.0

    for item in ordered_listings:
        metrics = score_listing(item, item.latitude, item.longitude)
        eff_price = float(metrics["effective_price_per_kg_inr"])
        stop_amount = round(float(item.quantity_kg) * eff_price, 2)
        stop_pricing.append((item, stop_amount, round(stop_amount * 0.05, 2)))
        total_amount_inr = round(total_amount_inr + stop_amount, 2)
        total_kg = round(total_kg + float(item.quantity_kg), 2)

    if total_amount_inr > 0 and payload.payment_method == "wallet":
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

    created_requests: list[MaterialRequest] = []
    for item, stop_amount, stop_fee in stop_pricing:
        if stop_amount > 0:
            stop_method = (
                payload.payment_method
                if payload.payment_method in ("upi_demo", "wallet")
                else "upi_demo"
            )
            stop_pay_status = "escrow_held"
        else:
            stop_method = "free"
            stop_pay_status = "not_required"

        req = MaterialRequest(
            listing_id=item.id,
            buyer_id=current_user.id if current_user is not None else None,
            buyer_name=resolved_buyer_name.strip(),
            buyer_locality=resolved_buyer_locality.strip(),
            requested_qty_kg=item.quantity_kg,
            message=payload.message.strip(),
            status="pending",
            total_amount_inr=stop_amount,
            platform_fee_inr=stop_fee,
            payment_method=stop_method,
            payment_status=stop_pay_status,
            delivery_stage="requested",
        )
        db.add(req)
        db.flush()
        created_requests.append(req)

        if stop_pay_status == "escrow_held":
            db.add(
                TransactionLog(
                    request_id=req.id,
                    tx_code=generate_tx_code(db),
                    tx_type="escrow_hold",
                    from_party=req.buyer_name,
                    to_party="EcoConnect Escrow",
                    amount_inr=stop_amount,
                    payment_method=stop_method,
                    notes=f"Milk-Run cluster hold for {item.title}",
                )
            )

    db.commit()
    req_ids = [r.id for r in created_requests]

    await record_and_broadcast(
        db=db,
        event_type="cluster_claimed",
        summary=(
            f"Milk-Run Cluster claimed ({len(created_requests)} stops • "
            f"{total_kg:g} kg) by {resolved_buyer_name}"
        ),
        material_type=ordered_listings[0].material_type,
        quantity_kg=total_kg,
        payload={
            "listing_ids": unique_ids,
            "request_ids": req_ids,
            "total_amount_inr": total_amount_inr,
        },
    )

    return ClusterClaimResponse(
        claimed_count=len(created_requests),
        total_amount_inr=total_amount_inr,
        request_ids=req_ids,
    )


@router.get("/quick-templates", response_model=QuickTemplatesResponse)
def get_quick_templates(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("supplier", "admin")),
) -> QuickTemplatesResponse:
    """Return real previous listings from the active supplier plus demo fallback presets."""
    query = db.query(WasteListing)
    if current_user.role == "supplier":
        supplier_rows = (
            query.filter(
                or_(
                    WasteListing.supplier_id == current_user.id,
                    WasteListing.supplier_name == current_user.name,
                )
            )
            .order_by(WasteListing.created_at.desc(), WasteListing.id.desc())
            .all()
        )
    else:
        supplier_rows = (
            query.order_by(WasteListing.created_at.desc(), WasteListing.id.desc()).all()
        )

    scoped_listings = supplier_rows
    total_posted_kg = round(
        sum(float(item.quantity_kg) for item in scoped_listings), 1
    )

    released_txs = (
        db.query(TransactionLog)
        .filter(
            TransactionLog.tx_type == "escrow_release",
            or_(
                TransactionLog.to_party == current_user.name,
                current_user.role == "admin",
            ),
        )
        .all()
    )
    total_earned_inr = round(sum(float(tx.amount_inr) for tx in released_txs), 2)

    templates: list[QuickTemplateItem] = []
    seen_titles: set[str] = set()

    # Prefer real custom (non-demo) supplier listings first, then any supplier listings
    ordered_real = sorted(
        scoped_listings,
        key=lambda item: (item.is_demo_data, -item.id),
    )
    for item in ordered_real:
        if len(templates) >= 3:
            break
        key = item.title.strip().lower()
        if key in seen_titles:
            continue
        seen_titles.add(key)
        source_label = (
            "Previous Batch" if not item.is_demo_data else "Recent Demo Batch"
        )
        templates.append(
            QuickTemplateItem(
                id=f"listing-{item.id}",
                title=item.title,
                material_type=item.material_type,  # type: ignore[arg-type]
                quantity_kg=item.quantity_kg,
                pricing_mode=item.pricing_mode,  # type: ignore[arg-type]
                price_per_kg_inr=item.price_per_kg_inr,
                expiry_hours=4.0 if item.material_type == "food_scraps" else 168.0,
                condition_notes=item.condition_notes or "Repeat of previous batch.",
                estimated_co2e_kg=calculate_co2e_avoided(
                    item.material_type, item.quantity_kg
                ),
                source=source_label,
            )
        )

    for preset in DEFAULT_CLOSING_TEMPLATES:
        if len(templates) >= 3:
            break
        if preset["title"].lower() in seen_titles:
            continue
        seen_titles.add(preset["title"].lower())
        templates.append(
            QuickTemplateItem(
                **preset,
                estimated_co2e_kg=calculate_co2e_avoided(
                    preset["material_type"], preset["quantity_kg"]
                ),
            )
        )

    distinct_days = len({to_naive_utc(item.created_at).date() for item in scoped_listings})
    streak_days = max(1, distinct_days) if scoped_listings else 0
    return QuickTemplatesResponse(
        streak_days=streak_days,
        total_posted_kg=total_posted_kg,
        total_earned_inr=total_earned_inr,
        templates=templates[:3],
    )


@router.get("/{listing_id}", response_model=WasteListingRead)
def get_waste_listing(
    listing_id: int,
    buyer_lat: float = Query(default=17.4849, ge=-90.0, le=90.0),
    buyer_lng: float = Query(default=78.4138, ge=-180.0, le=180.0),
    preferred_material: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("buyer", "supplier", "admin")),
) -> WasteListingRead:
    """Return a single enriched listing by ID."""
    listing = (
        db.query(WasteListing)
        .options(joinedload(WasteListing.supplier))
        .filter(WasteListing.id == listing_id)
        .first()
    )
    if listing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Listing {listing_id} not found.",
        )
    if current_user.role == "supplier" and (
        listing.supplier_id != current_user.id
        and listing.supplier_name != current_user.name
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You may only view your own surplus listings.",
        )
    return _serialize_listing(
        listing=listing,
        buyer_lat=buyer_lat,
        buyer_lng=buyer_lng,
        preferred_material=preferred_material,
    )


@router.post("", response_model=WasteListingRead, status_code=status.HTTP_201_CREATED)
async def create_waste_listing(
    payload: WasteListingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("supplier", "admin")),
) -> WasteListingRead:
    """Publish a new material listing, compute UTC expires_at, and broadcast live."""
    resolved_supplier_name = payload.supplier_name or current_user.name
    if not resolved_supplier_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="supplier_name is required.",
        )

    pricing_mode = payload.pricing_mode
    price_per_kg = float(payload.price_per_kg_inr) if pricing_mode == "paid" else 0.0
    if pricing_mode == "paid" and price_per_kg <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="price_per_kg_inr must be greater than 0 for paid listings.",
        )

    expires_at = utc_now_naive() + timedelta(hours=float(payload.expiry_hours))

    listing = WasteListing(
        title=payload.title.strip(),
        material_type=payload.material_type,
        quantity_kg=payload.quantity_kg,
        pricing_mode=pricing_mode,
        price_per_kg_inr=round(price_per_kg, 2),
        supplier_id=current_user.id,
        supplier_name=resolved_supplier_name.strip(),
        locality=payload.locality.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        expires_at=expires_at,
        condition_notes=payload.condition_notes.strip(),
        status="available",
        is_demo_data=False,
    )
    db.add(listing)
    db.commit()
    db.refresh(listing)

    price_tag = "Free" if pricing_mode == "free" else f"₹{price_per_kg:g}/kg"
    await record_and_broadcast(
        db=db,
        event_type="listing_created",
        summary=(
            f"New {listing.material_type.replace('_', ' ')} "
            f"({listing.quantity_kg:g} kg • {price_tag}) posted in {listing.locality}: {listing.title}"
        ),
        material_type=listing.material_type,
        quantity_kg=listing.quantity_kg,
        payload={
            "listing_id": listing.id,
            "title": listing.title,
            "locality": listing.locality,
            "pricing_mode": listing.pricing_mode,
        },
    )

    return _serialize_listing(
        listing=listing,
        buyer_lat=17.4849,
        buyer_lng=78.4138,
    )


@router.patch("/{listing_id}", response_model=WasteListingRead)
async def update_waste_listing(
    listing_id: int,
    payload: WasteListingUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("supplier", "admin")),
) -> WasteListingRead:
    """Allow listing owner Supplier or Admin to update an available surplus batch."""
    listing = (
        db.query(WasteListing)
        .options(joinedload(WasteListing.supplier))
        .filter(WasteListing.id == listing_id)
        .first()
    )
    if listing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Listing {listing_id} not found.",
        )

    if current_user.role == "supplier" and (
        listing.supplier_id != current_user.id
        and listing.supplier_name != current_user.name
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You may only edit your own surplus listings.",
        )

    if listing.status != "available":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only available listings can be edited (currently '{listing.status}').",
        )

    if payload.title is not None:
        listing.title = payload.title.strip()
    if payload.quantity_kg is not None:
        listing.quantity_kg = float(payload.quantity_kg)
    if payload.pricing_mode is not None:
        listing.pricing_mode = payload.pricing_mode
        if payload.pricing_mode == "free":
            listing.price_per_kg_inr = 0.0
    if payload.price_per_kg_inr is not None and listing.pricing_mode == "paid":
        if payload.price_per_kg_inr <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="price_per_kg_inr must be greater than 0 for paid listings.",
            )
        listing.price_per_kg_inr = round(float(payload.price_per_kg_inr), 2)
    if listing.pricing_mode == "paid" and listing.price_per_kg_inr <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="price_per_kg_inr must be greater than 0 for paid listings.",
        )
    if payload.locality is not None:
        listing.locality = payload.locality.strip()
    if payload.latitude is not None:
        listing.latitude = payload.latitude
    if payload.longitude is not None:
        listing.longitude = payload.longitude
    if payload.expiry_hours is not None:
        listing.expires_at = utc_now_naive() + timedelta(hours=float(payload.expiry_hours))
    if payload.condition_notes is not None:
        listing.condition_notes = payload.condition_notes.strip()

    db.commit()
    db.refresh(listing)

    await record_and_broadcast(
        db=db,
        event_type="listing_updated",
        summary=f"Updated batch: {listing.title} ({listing.quantity_kg:g} kg in {listing.locality})",
        material_type=listing.material_type,
        quantity_kg=listing.quantity_kg,
        payload={"listing_id": listing.id, "title": listing.title},
    )

    return _serialize_listing(
        listing=listing,
        buyer_lat=17.4849,
        buyer_lng=78.4138,
    )


@router.delete("/{listing_id}")
async def delete_waste_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("supplier", "admin")),
) -> dict[str, object]:
    """Delete a waste listing (owner Supplier or Admin) and broadcast live."""
    listing = db.query(WasteListing).filter(WasteListing.id == listing_id).first()
    if listing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Listing {listing_id} not found.",
        )

    if current_user.role == "supplier":
        if (
            listing.supplier_id != current_user.id
            and listing.supplier_name != current_user.name
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You may only cancel your own surplus listings.",
            )
        if listing.status == "completed":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Completed listings cannot be cancelled.",
            )

    title = listing.title
    material_type = listing.material_type
    quantity_kg = listing.quantity_kg
    locality = listing.locality

    db.query(MaterialRequest).filter(
        MaterialRequest.listing_id == listing_id
    ).delete(synchronize_session=False)
    db.delete(listing)
    db.commit()

    await record_and_broadcast(
        db=db,
        event_type="listing_deleted",
        summary=f"Listing removed by {current_user.role}: {title} ({locality})",
        material_type=material_type,
        quantity_kg=quantity_kg,
        payload={"listing_id": listing_id, "title": title, "locality": locality},
    )

    return {"deleted": True, "id": listing_id}
