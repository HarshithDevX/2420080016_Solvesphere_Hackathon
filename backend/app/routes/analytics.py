"""Live ESG impact analytics, financial ledger, activity feed, and CSV export routes."""

import csv
import io
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends, Response
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from ..auth import get_current_user, require_roles
from ..database import get_db, to_naive_utc, to_utc_z, utc_now_naive
from ..models import (
    ActivityEvent,
    MaterialRequest,
    TransactionLog,
    User,
    WasteListing,
)
from ..schemas import (
    ActivityEventRead,
    AdminOverviewResponse,
    EmissionAssumptions,
    FinanceAnalyticsResponse,
    ImpactAnalyticsResponse,
    LedgerUserSummary,
    MaterialImpactItem,
    MyWalletResponse,
    TransactionLogRead,
)
from ..services.impact_calc import calculate_co2e_avoided, get_emission_assumptions

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])

MATERIAL_SPECS = (
    ("food_scraps", "Food Scraps"),
    ("sawdust", "Sawdust"),
    ("packaging", "Packaging"),
)

DISCLAIMER_TEXT = (
    "Demo estimates using placeholder emission factors and synthetic Hyderabad sample listings."
)


def _collect_completed_exchanges(
    listings: list[WasteListing],
) -> list[dict[str, Any]]:
    """Extract normalized completed exchange records from listings and requests."""
    exchanges: list[dict[str, Any]] = []
    for listing in listings:
        if listing.status != "completed":
            continue

        completed_requests = [
            req for req in listing.requests if req.status == "completed"
        ]
        if completed_requests:
            for req in completed_requests:
                qty = float(req.requested_qty_kg)
                exchanges.append(
                    {
                        "exchange_id": f"REQ-{req.id}",
                        "listing_id": listing.id,
                        "title": listing.title,
                        "material_type": listing.material_type,
                        "supplier_name": listing.supplier_name,
                        "locality": listing.locality,
                        "buyer_name": req.buyer_name,
                        "buyer_locality": req.buyer_locality,
                        "diverted_qty_kg": round(qty, 2),
                        "co2e_avoided_kg": calculate_co2e_avoided(
                            listing.material_type, qty
                        ),
                        "is_demo_data": listing.is_demo_data,
                        "completed_at": to_utc_z(req.created_at),
                    }
                )
        else:
            qty = float(listing.quantity_kg)
            exchanges.append(
                {
                    "exchange_id": f"DEMO-{listing.id}",
                    "listing_id": listing.id,
                    "title": listing.title,
                    "material_type": listing.material_type,
                    "supplier_name": listing.supplier_name,
                    "locality": listing.locality,
                    "buyer_name": "Local Demo Partner",
                    "buyer_locality": listing.locality,
                    "diverted_qty_kg": round(qty, 2),
                    "co2e_avoided_kg": calculate_co2e_avoided(
                        listing.material_type, qty
                    ),
                    "is_demo_data": listing.is_demo_data,
                    "completed_at": to_utc_z(listing.created_at),
                }
            )
    return exchanges


@router.get("/overview", response_model=AdminOverviewResponse)
def get_admin_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> AdminOverviewResponse:
    """Return platform-wide real-time KPI counts for Admin Operations Overview."""
    _ = current_user
    now = utc_now_naive()
    users = db.query(User).filter(User.is_active.is_(True)).all()
    active_suppliers = sum(1 for u in users if u.role == "supplier")
    active_receivers = sum(1 for u in users if u.role == "buyer")
    active_agents = sum(1 for u in users if u.role == "agent")

    listings = db.query(WasteListing).options(joinedload(WasteListing.requests)).all()
    available_materials = sum(
        1
        for item in listings
        if item.status == "available" and to_naive_utc(item.expires_at) > now
    )

    all_requests = db.query(MaterialRequest).all()
    pending_orders = sum(1 for r in all_requests if r.status == "pending")
    active_deliveries = sum(1 for r in all_requests if r.status == "accepted")

    completed_exchanges = _collect_completed_exchanges(listings)
    total_waste_diverted_kg = round(
        sum(item["diverted_qty_kg"] for item in completed_exchanges), 2
    )
    total_co2e_avoided_kg = round(
        sum(item["co2e_avoided_kg"] for item in completed_exchanges), 2
    )

    return AdminOverviewResponse(
        active_suppliers=active_suppliers,
        active_receivers=active_receivers,
        active_agents=active_agents,
        available_materials=available_materials,
        pending_orders=pending_orders,
        active_deliveries=active_deliveries,
        total_waste_diverted_kg=total_waste_diverted_kg,
        total_co2e_avoided_kg=total_co2e_avoided_kg,
    )


@router.get("/impact", response_model=ImpactAnalyticsResponse)
def get_impact_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> ImpactAnalyticsResponse:
    """Compute live waste diversion and CO2e avoidance metrics from SQLite (Admin only)."""
    _ = current_user
    now = utc_now_naive()
    urgent_cutoff = now + timedelta(hours=6)

    listings = (
        db.query(WasteListing)
        .options(joinedload(WasteListing.requests))
        .all()
    )

    completed_exchanges = _collect_completed_exchanges(listings)
    total_kg_diverted = round(
        sum(item["diverted_qty_kg"] for item in completed_exchanges), 2
    )
    total_co2e_avoided = round(
        sum(item["co2e_avoided_kg"] for item in completed_exchanges), 2
    )

    active_listings = 0
    urgent_listings_count = 0

    material_stats: dict[str, dict[str, float | int]] = {
        mat: {"kg_diverted": 0.0, "co2e_avoided_kg": 0.0, "active_count": 0}
        for mat, _ in MATERIAL_SPECS
    }

    for listing in listings:
        expires_at = to_naive_utc(listing.expires_at)
        if listing.status == "available" and expires_at > now:
            active_listings += 1
            if listing.material_type in material_stats:
                material_stats[listing.material_type]["active_count"] += 1
            if expires_at <= urgent_cutoff:
                urgent_listings_count += 1

    for ex in completed_exchanges:
        mat = ex["material_type"]
        if mat in material_stats:
            material_stats[mat]["kg_diverted"] += ex["diverted_qty_kg"]
            material_stats[mat]["co2e_avoided_kg"] += ex["co2e_avoided_kg"]

    by_material = [
        MaterialImpactItem(
            material=mat,  # type: ignore[arg-type]
            label=label,
            kg_diverted=round(float(material_stats[mat]["kg_diverted"]), 2),
            co2e_avoided_kg=round(float(material_stats[mat]["co2e_avoided_kg"]), 2),
            active_count=int(material_stats[mat]["active_count"]),
        )
        for mat, label in MATERIAL_SPECS
    ]

    assumptions_dict = get_emission_assumptions()

    return ImpactAnalyticsResponse(
        total_kg_diverted=total_kg_diverted,
        total_co2e_avoided_kg=total_co2e_avoided,
        completed_exchanges=len(completed_exchanges),
        active_listings=active_listings,
        urgent_listings_count=urgent_listings_count,
        by_material=by_material,
        assumptions=EmissionAssumptions(**assumptions_dict),
        disclaimer=DISCLAIMER_TEXT,
    )


@router.get("/finance", response_model=FinanceAnalyticsResponse)
def get_finance_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> FinanceAnalyticsResponse:
    """Return live escrow ledger KPIs, recent transactions, and user trust/wallets (Admin only)."""
    _ = current_user
    held_requests = (
        db.query(MaterialRequest)
        .filter(MaterialRequest.payment_status == "escrow_held")
        .all()
    )
    escrow_held_inr = round(
        sum(float(req.total_amount_inr) for req in held_requests), 2
    )

    all_txs = (
        db.query(TransactionLog)
        .order_by(TransactionLog.created_at.desc(), TransactionLog.id.desc())
        .all()
    )
    total_released_inr = round(
        sum(float(tx.amount_inr) for tx in all_txs if tx.tx_type == "escrow_release"),
        2,
    )
    platform_revenue_inr = round(
        sum(float(tx.amount_inr) for tx in all_txs if tx.tx_type == "platform_fee"),
        2,
    )
    total_gmv_inr = round(
        escrow_held_inr + total_released_inr + platform_revenue_inr, 2
    )

    users = db.query(User).order_by(User.id.asc()).all()

    return FinanceAnalyticsResponse(
        total_gmv_inr=total_gmv_inr,
        escrow_held_inr=escrow_held_inr,
        total_released_inr=total_released_inr,
        platform_revenue_inr=platform_revenue_inr,
        transactions=[
            TransactionLogRead(
                id=tx.id,
                request_id=tx.request_id,
                tx_code=tx.tx_code,
                tx_type=tx.tx_type,  # type: ignore[arg-type]
                from_party=tx.from_party,
                to_party=tx.to_party,
                amount_inr=round(float(tx.amount_inr), 2),
                payment_method=tx.payment_method,
                notes=tx.notes,
                created_at=to_naive_utc(tx.created_at),
            )
            for tx in all_txs[:30]
        ],
        users=[
            LedgerUserSummary(
                id=u.id,
                name=u.name,
                role=u.role,  # type: ignore[arg-type]
                locality=u.locality,
                wallet_balance_inr=round(float(u.wallet_balance_inr), 2),
                trust_rating=round(float(u.trust_rating), 2),
                ratings_count=int(u.ratings_count),
                is_active=bool(u.is_active),
            )
            for u in users
        ],
    )


@router.get("/my-wallet", response_model=MyWalletResponse)
def get_my_wallet(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyWalletResponse:
    """Return personal wallet metrics and filtered transactions for the active user."""
    all_reqs = (
        db.query(MaterialRequest)
        .options(joinedload(MaterialRequest.listing))
        .all()
    )

    relevant_request_ids: set[int] = set()
    pending_escrow_inr = 0.0
    for req in all_reqs:
        if req.listing is None:
            continue
        involved = False
        if current_user.role == "buyer":
            involved = req.buyer_id == current_user.id or req.buyer_name == current_user.name
        elif current_user.role == "supplier":
            involved = (
                req.listing.supplier_id == current_user.id
                or req.listing.supplier_name == current_user.name
            )
        elif current_user.role == "agent":
            involved = (
                req.assigned_agent_id == current_user.id
                or (req.assigned_agent_name is not None and req.assigned_agent_name == current_user.name)
            )
        elif current_user.role == "admin":
            involved = True

        if involved:
            relevant_request_ids.add(req.id)
            if req.payment_status == "escrow_held":
                if current_user.role == "supplier":
                    pending_escrow_inr += max(
                        0.0, float(req.total_amount_inr) - float(req.platform_fee_inr)
                    )
                else:
                    pending_escrow_inr += float(req.total_amount_inr)

    tx_query = db.query(TransactionLog)
    if current_user.role != "admin":
        conditions = [
            TransactionLog.from_party == current_user.name,
            TransactionLog.to_party == current_user.name,
        ]
        if relevant_request_ids:
            conditions.append(TransactionLog.request_id.in_(relevant_request_ids))
        tx_query = tx_query.filter(or_(*conditions))

    user_txs = (
        tx_query.order_by(TransactionLog.created_at.desc(), TransactionLog.id.desc())
        .limit(40)
        .all()
    )

    total_received_inr = round(
        sum(
            float(tx.amount_inr)
            for tx in user_txs
            if tx.tx_type in ("escrow_release", "escrow_refund")
            and (
                current_user.role == "supplier"
                and tx.tx_type == "escrow_release"
                or (tx.to_party == current_user.name)
            )
        ),
        2,
    )
    total_spent_inr = round(
        sum(
            float(tx.amount_inr)
            for tx in user_txs
            if tx.tx_type == "escrow_hold"
            and (current_user.role == "buyer" or tx.from_party == current_user.name)
        ),
        2,
    )

    return MyWalletResponse(
        wallet_balance_inr=round(float(current_user.wallet_balance_inr), 2),
        total_received_inr=total_received_inr,
        total_spent_inr=total_spent_inr,
        pending_escrow_inr=round(pending_escrow_inr, 2),
        transactions=[
            TransactionLogRead(
                id=tx.id,
                request_id=tx.request_id,
                tx_code=tx.tx_code,
                tx_type=tx.tx_type,  # type: ignore[arg-type]
                from_party=tx.from_party,
                to_party=tx.to_party,
                amount_inr=round(float(tx.amount_inr), 2),
                payment_method=tx.payment_method,
                notes=tx.notes,
                created_at=to_naive_utc(tx.created_at),
            )
            for tx in user_txs
        ],
    )


@router.get("/activity", response_model=list[ActivityEventRead])
def get_activity_feed(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ActivityEventRead]:
    """Return latest activity events (full feed for Admin, operational feed for users)."""
    query = db.query(ActivityEvent)
    if current_user.role != "admin":
        query = query.filter(ActivityEvent.event_type != "user_moderated")
    events = (
        query.order_by(ActivityEvent.created_at.desc(), ActivityEvent.id.desc())
        .limit(25)
        .all()
    )
    return [
        ActivityEventRead(
            id=event.id,
            event_type=event.event_type,
            summary=event.summary,
            material_type=event.material_type,
            quantity_kg=event.quantity_kg,
            created_at=to_naive_utc(event.created_at),
        )
        for event in events
    ]


@router.get("/export-csv")
def export_impact_csv(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Response:
    """Return a downloadable CSV ESG diversion report of completed exchanges (Admin only)."""
    _ = current_user
    listings = (
        db.query(WasteListing)
        .options(joinedload(WasteListing.requests))
        .order_by(WasteListing.id.asc())
        .all()
    )
    completed_exchanges = _collect_completed_exchanges(listings)

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "exchange_id",
            "listing_id",
            "title",
            "material_type",
            "supplier_name",
            "locality",
            "buyer_name",
            "buyer_locality",
            "diverted_qty_kg",
            "co2e_avoided_kg",
            "is_demo_data",
            "completed_at",
        ]
    )
    for row in completed_exchanges:
        writer.writerow(
            [
                row["exchange_id"],
                row["listing_id"],
                row["title"],
                row["material_type"],
                row["supplier_name"],
                row["locality"],
                row["buyer_name"],
                row["buyer_locality"],
                row["diverted_qty_kg"],
                row["co2e_avoided_kg"],
                row["is_demo_data"],
                row["completed_at"],
            ]
        )

    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="ecoconnect_impact_report.csv"'
        },
    )
