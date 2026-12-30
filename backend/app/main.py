"""FastAPI application entrypoint, startup seeding, WebSocket stream, and watchdog."""

import asyncio
import contextlib
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware

from .auth import hash_password, resolve_user_from_raw_token, verify_password
from .database import SessionLocal, init_db, to_utc_z, utc_now_naive
from .models import (
    ActivityEvent,
    MaterialRequest,
    TransactionLog,
    User,
    WasteListing,
)
from .realtime import count_urgent_listings, expiry_watchdog_loop, manager
from .routes import admin_routes, analytics, auth_routes, listings, requests

DATA_FILE = (
    Path(__file__).resolve().parent.parent.parent / "data" / "demo_listings.json"
)


def _seed_demo_data() -> None:
    """Ensure all 4 demo personas exist, then seed demo listings, requests, ledger, and feed."""
    db = SessionLocal()
    try:
        now = utc_now_naive()

        demo_users = [
            User(
                name="GreenGrow Urban Composters (Demo Receiver)",
                email="buyer@ecoconnect.demo",
                password_hash=hash_password("demo123"),
                role="buyer",
                locality="Kukatpally",
                latitude=17.4849,
                longitude=78.4138,
                preferred_material="food_scraps",
                wallet_balance_inr=12500.0,
                trust_rating=4.9,
                ratings_count=18,
                is_active=True,
            ),
            User(
                name="Deccan Kitchen & Woodworks (Demo Supplier)",
                email="supplier@ecoconnect.demo",
                password_hash=hash_password("demo123"),
                role="supplier",
                locality="Madhapur",
                latitude=17.4483,
                longitude=78.3915,
                preferred_material=None,
                wallet_balance_inr=3400.0,
                trust_rating=4.8,
                ratings_count=14,
                is_active=True,
            ),
            User(
                name="Ravi Kumar — EcoFleet EV Dispatch (Demo Agent)",
                email="agent@ecoconnect.demo",
                password_hash=hash_password("demo123"),
                role="agent",
                locality="Miyapur",
                latitude=17.4968,
                longitude=78.3614,
                preferred_material=None,
                wallet_balance_inr=1850.0,
                trust_rating=4.9,
                ratings_count=27,
                is_active=True,
            ),
            User(
                name="Meera Nair (Demo Admin)",
                email="admin@ecoconnect.demo",
                password_hash=hash_password("demo123"),
                role="admin",
                locality="Hyderabad",
                latitude=17.4399,
                longitude=78.4983,
                preferred_material=None,
                wallet_balance_inr=0.0,
                trust_rating=5.0,
                ratings_count=0,
                is_active=True,
            ),
        ]
        changed_user = False
        for candidate in demo_users:
            existing = (
                db.query(User).filter(User.email == candidate.email).first()
            )
            if existing is None:
                db.add(candidate)
                changed_user = True
            elif auth_routes.DEMO_MODE_ENABLED:
                # Repair legacy demo DB hashes (e.g. earlier 'demo1234' -> 'demo123')
                # without overwriting existing wallet/order history.
                if not verify_password("demo123", existing.password_hash):
                    existing.password_hash = hash_password("demo123")
                    changed_user = True
                if not existing.is_active:
                    existing.is_active = True
                    changed_user = True
        if changed_user:
            db.commit()

        buyer_user = (
            db.query(User)
            .filter(User.role == "buyer")
            .order_by(User.id.asc())
            .first()
        )
        supplier_user = (
            db.query(User)
            .filter(User.role == "supplier")
            .order_by(User.id.asc())
            .first()
        )
        agent_user = (
            db.query(User)
            .filter(User.role == "agent")
            .order_by(User.id.asc())
            .first()
        )

        if db.query(WasteListing).count() == 0 and DATA_FILE.exists():
            raw_items = json.loads(DATA_FILE.read_text(encoding="utf-8"))
            seeded_listings: list[WasteListing] = []
            for item in raw_items:
                expiry_hours = float(item.get("expiry_hours", 24))
                seeded_listings.append(
                    WasteListing(
                        title=item["title"],
                        material_type=item["material_type"],
                        quantity_kg=float(item["quantity_kg"]),
                        pricing_mode=item.get("pricing_mode", "free"),
                        price_per_kg_inr=float(item.get("price_per_kg_inr", 0.0)),
                        supplier_id=supplier_user.id if supplier_user else None,
                        supplier_name=item["supplier_name"],
                        locality=item["locality"],
                        latitude=float(item["latitude"]),
                        longitude=float(item["longitude"]),
                        expires_at=now + timedelta(hours=expiry_hours),
                        condition_notes=item.get("condition_notes", ""),
                        status=item.get("status", "available"),
                        is_demo_data=bool(item.get("is_demo_data", True)),
                    )
                )
            db.add_all(seeded_listings)
            db.commit()

        if db.query(MaterialRequest).count() == 0:
            tx_seq = 1001
            tx_entries: list[TransactionLog] = []

            # 1. Seed completed requests + TransactionLog entries for completed demo listings
            completed_listings = (
                db.query(WasteListing)
                .filter(WasteListing.status == "completed")
                .order_by(WasteListing.id.asc())
                .all()
            )
            for idx, item in enumerate(completed_listings):
                gross = round(item.quantity_kg * item.price_per_kg_inr, 2)
                fee = round(gross * 0.05, 2) if gross > 0 else 0.0
                net = round(gross - fee, 2)
                req = MaterialRequest(
                    listing_id=item.id,
                    buyer_id=buyer_user.id if buyer_user else None,
                    buyer_name=(
                        buyer_user.name
                        if buyer_user
                        else "GreenGrow Urban Composters"
                    ),
                    buyer_locality=item.locality,
                    requested_qty_kg=item.quantity_kg,
                    message="Completed scheduled circular pickup via EcoFleet.",
                    status="completed",
                    total_amount_inr=gross,
                    platform_fee_inr=fee,
                    payment_method="upi_demo" if gross > 0 else "free",
                    payment_status="released" if gross > 0 else "not_required",
                    pickup_otp=f"{4810 + idx}",
                    delivery_stage="completed",
                    assigned_agent_id=agent_user.id if agent_user else None,
                    assigned_agent_name=(
                        agent_user.name
                        if agent_user
                        else "Ravi Kumar — EcoFleet EV Dispatch"
                    ),
                    quality_rating=5,
                    quality_feedback="Clean segregated material, zero contamination.",
                )
                db.add(req)
                db.flush()

                if gross > 0:
                    tx_entries.append(
                        TransactionLog(
                            request_id=req.id,
                            tx_code=f"ECO-TX-{tx_seq}",
                            tx_type="escrow_release",
                            from_party="EcoConnect Escrow",
                            to_party=item.supplier_name,
                            amount_inr=net,
                            payment_method="upi_demo",
                            notes=f"Seeded completed payout for {item.title}",
                        )
                    )
                    tx_seq += 1
                    tx_entries.append(
                        TransactionLog(
                            request_id=req.id,
                            tx_code=f"ECO-TX-{tx_seq}",
                            tx_type="platform_fee",
                            from_party="EcoConnect Escrow",
                            to_party="EcoConnect Platform",
                            amount_inr=fee,
                            payment_method="upi_demo",
                            notes=f"5% platform fee for {item.title}",
                        )
                    )
                    tx_seq += 1

            # 2. Seed an active accepted dispatch job on the reserved Kondapur listing
            reserved_listing = (
                db.query(WasteListing)
                .filter(WasteListing.status == "reserved")
                .order_by(WasteListing.id.asc())
                .first()
            )
            if reserved_listing is not None:
                gross = round(
                    reserved_listing.quantity_kg * reserved_listing.price_per_kg_inr, 2
                )
                fee = round(gross * 0.05, 2) if gross > 0 else 0.0
                active_req = MaterialRequest(
                    listing_id=reserved_listing.id,
                    buyer_id=buyer_user.id if buyer_user else None,
                    buyer_name=(
                        buyer_user.name
                        if buyer_user
                        else "GreenGrow Urban Composters"
                    ),
                    buyer_locality="Kukatpally",
                    requested_qty_kg=reserved_listing.quantity_kg,
                    message="EV van scheduled for pickup today; OTP ready at dock.",
                    status="accepted",
                    total_amount_inr=gross,
                    platform_fee_inr=fee,
                    payment_method="upi_demo" if gross > 0 else "free",
                    payment_status="escrow_held" if gross > 0 else "not_required",
                    pickup_otp="4821",
                    delivery_stage="accepted",
                    assigned_agent_id=agent_user.id if agent_user else None,
                    assigned_agent_name=(
                        agent_user.name
                        if agent_user
                        else "Ravi Kumar — EcoFleet EV Dispatch"
                    ),
                )
                db.add(active_req)
                db.flush()
                if gross > 0:
                    tx_entries.append(
                        TransactionLog(
                            request_id=active_req.id,
                            tx_code=f"ECO-TX-{tx_seq}",
                            tx_type="escrow_hold",
                            from_party=active_req.buyer_name,
                            to_party="EcoConnect Escrow",
                            amount_inr=gross,
                            payment_method="upi_demo",
                            notes=f"Active escrow hold for {reserved_listing.title}",
                        )
                    )
                    tx_seq += 1

            # 3. Seed 2 pending requests on available sawdust/packaging listings
            available_non_critical = (
                db.query(WasteListing)
                .filter(
                    WasteListing.status == "available",
                    WasteListing.material_type.in_(["sawdust", "packaging"]),
                )
                .order_by(WasteListing.id.asc())
                .limit(2)
                .all()
            )
            for idx, target in enumerate(available_non_critical):
                qty = min(25.0 if idx == 0 else 20.0, target.quantity_kg)
                gross = round(qty * target.price_per_kg_inr, 2)
                fee = round(gross * 0.05, 2) if gross > 0 else 0.0
                pending_req = MaterialRequest(
                    listing_id=target.id,
                    buyer_id=buyer_user.id if buyer_user else None,
                    buyer_name=(
                        buyer_user.name
                        if idx == 0 and buyer_user
                        else "Hyderabad Craft Packaging Co."
                    ),
                    buyer_locality="Kukatpally" if idx == 0 else "Madhapur",
                    requested_qty_kg=qty,
                    message=(
                        "Can collect today afternoon with reusable woven sacks."
                        if idx == 0
                        else "Needed for local D2C fulfillment dispatch this week."
                    ),
                    status="pending",
                    total_amount_inr=gross,
                    platform_fee_inr=fee,
                    payment_method="upi_demo" if gross > 0 else "free",
                    payment_status="escrow_held" if gross > 0 else "not_required",
                    delivery_stage="requested",
                )
                db.add(pending_req)
                db.flush()
                if gross > 0:
                    tx_entries.append(
                        TransactionLog(
                            request_id=pending_req.id,
                            tx_code=f"ECO-TX-{tx_seq}",
                            tx_type="escrow_hold",
                            from_party=pending_req.buyer_name,
                            to_party="EcoConnect Escrow",
                            amount_inr=gross,
                            payment_method="upi_demo",
                            notes=f"Escrow hold for pending request on {target.title}",
                        )
                    )
                    tx_seq += 1

            if tx_entries:
                db.add_all(tx_entries)
            db.commit()

        if db.query(ActivityEvent).count() == 0:
            completed_demo = (
                db.query(WasteListing)
                .filter(WasteListing.status == "completed")
                .order_by(WasteListing.id.asc())
                .all()
            )
            seed_events = [
                ActivityEvent(
                    event_type="exchange_completed",
                    summary=(
                        f"Demo diversion recorded: {item.quantity_kg:g} kg of "
                        f"{item.title} in {item.locality}"
                    ),
                    material_type=item.material_type,
                    quantity_kg=item.quantity_kg,
                )
                for item in completed_demo
            ]
            db.add_all(seed_events)
            db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize SQLite schema, seed demo records, and run the expiry watchdog."""
    init_db()
    _seed_demo_data()
    watchdog_task = asyncio.create_task(expiry_watchdog_loop(interval_seconds=15))
    try:
        yield
    finally:
        watchdog_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await watchdog_task


app = FastAPI(
    title="EcoConnect API",
    description=(
        "Real-time hyperlocal waste-to-raw-material matching platform for "
        "SolveSphere 2026 (P13: matching food scraps, sawdust, and packaging)."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "*",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_routes.router)
app.include_router(listings.router)
app.include_router(requests.router)
app.include_router(analytics.router)
app.include_router(admin_routes.router)


@app.get("/api/health", tags=["System"])
def health_check() -> dict[str, str]:
    """Report service health status for monitoring and frontend checks."""
    return {
        "status": "ok",
        "service": "ecoconnect-api",
        "database": "sqlite",
    }


@app.websocket("/ws/live")
async def websocket_live(
    websocket: WebSocket,
    token: str | None = Query(default=None),
) -> None:
    """Stream live marketplace events to authenticated clients over WebSocket."""
    db = SessionLocal()
    try:
        user = resolve_user_from_raw_token(token, db)
    finally:
        db.close()

    if user is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await manager.connect(websocket)
    try:
        urgent_count = count_urgent_listings()
        await websocket.send_json(
            {
                "type": "watchdog_heartbeat",
                "urgent_count": urgent_count,
                "timestamp": to_utc_z(utc_now_naive()),
            }
        )
        while True:
            raw = await websocket.receive_text()
            if raw.strip().lower() == "ping":
                await websocket.send_json(
                    {
                        "type": "pong",
                        "timestamp": to_utc_z(utc_now_naive()),
                    }
                )
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)
