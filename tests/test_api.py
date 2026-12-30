"""End-to-end API, RBAC security, escrow, 5-stage dispatch, rating, and WS tests."""

import csv
import io
import os
import shutil
import sys
import tempfile
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

_TEST_DB_DIR = tempfile.mkdtemp(prefix="ecoconnect_test_")
_TEST_DB_PATH = Path(_TEST_DB_DIR) / "test_ecoconnect.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_PATH.as_posix()}"
os.environ["JWT_SECRET"] = "ecoconnect-test-suite-secret-key-2026"

from app.database import SessionLocal, engine, utc_now_naive  # noqa: E402
from app.main import app  # noqa: E402
from app.models import WasteListing  # noqa: E402
from app.realtime import process_expiry_watchdog_tick  # noqa: E402
from app.services.matcher import haversine_km, score_listing  # noqa: E402


@pytest.fixture(scope="module")
def client() -> TestClient:
    """Run FastAPI app lifespan once against an isolated temporary SQLite DB."""
    with TestClient(app) as test_client:
        yield test_client
    engine.dispose()
    shutil.rmtree(_TEST_DB_DIR, ignore_errors=True)


def test_health_endpoint(client: TestClient) -> None:
    """Verify service health endpoint returns 200 OK."""
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["service"] == "ecoconnect-api"


def test_four_role_demo_login_and_auth_flow(client: TestClient) -> None:
    """Verify demo-login supports buyer, supplier, agent, admin and wallet/trust fields."""
    expected_wallets = {
        "buyer": 12500.0,
        "supplier": 3400.0,
        "agent": 1850.0,
        "admin": 0.0,
    }
    for role, expected_wallet in expected_wallets.items():
        resp = client.post("/api/auth/demo-login", json={"role": role})
        assert resp.status_code == 200
        body = resp.json()
        assert body["token_type"] == "bearer"
        assert body["access_token"]
        assert body["user"]["role"] == role
        assert body["user"]["wallet_balance_inr"] == expected_wallet

        me_resp = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {body['access_token']}"},
        )
        assert me_resp.status_code == 200
        me_data = me_resp.json()
        assert {
            "id",
            "name",
            "email",
            "role",
            "locality",
            "latitude",
            "longitude",
            "preferred_material",
            "wallet_balance_inr",
            "trust_rating",
            "ratings_count",
        }.issubset(set(me_data.keys()))
        assert me_data["email"] == body["user"]["email"]

    assert client.get("/api/auth/me").status_code == 401

    reg_resp = client.post(
        "/api/auth/register",
        json={
            "name": "Test Compost Collective",
            "email": "compost@hyderabad.test",
            "password": "securepassword123",
            "role": "buyer",
            "locality": "Kondapur",
            "latitude": 17.4622,
            "longitude": 78.3568,
            "preferred_material": "food_scraps",
        },
    )
    assert reg_resp.status_code == 201
    assert reg_resp.json()["user"]["email"] == "compost@hyderabad.test"

    login_resp = client.post(
        "/api/auth/login",
        json={"email": "compost@hyderabad.test", "password": "securepassword123"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["access_token"]


def test_matching_math_and_listings_contracts(client: TestClient) -> None:
    """Verify scoring formula, pricing fields, Z timestamps, and radius filters."""
    assert haversine_km(17.4849, 78.4138, 17.4849, 78.4138) == 0.0
    synthetic_listing = {
        "latitude": 17.4849,
        "longitude": 78.4138,
        "material_type": "food_scraps",
        "quantity_kg": 20.0,
        "expires_at": utc_now_naive() + timedelta(hours=4),
    }
    scored = score_listing(
        synthetic_listing, 17.4849, 78.4138, preferred_material="food_scraps"
    )
    assert scored["match_score"] == 100
    assert scored["urgency_level"] == "critical"
    assert "Matches preferred material" in scored["match_reason"]

    buyer_headers = {
        "Authorization": f"Bearer {client.post('/api/auth/demo-login', json={'role': 'buyer'}).json()['access_token']}"
    }
    resp = client.get(
        "/api/listings",
        headers=buyer_headers,
        params={
            "buyer_lat": 17.4849,
            "buyer_lng": 78.4138,
            "preferred_material": "food_scraps",
        },
    )
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) >= 7

    for item in items:
        assert item["expires_at"].endswith("Z")
        assert item["created_at"].endswith("Z")
        assert item["pricing_mode"] in ("free", "paid")
        assert "price_per_kg_inr" in item
        assert "supplier_trust_rating" in item

    scores = [item["match_score"] for item in items]
    assert scores == sorted(scores, reverse=True)

    near_resp = client.get(
        "/api/listings",
        headers=buyer_headers,
        params={
            "buyer_lat": 17.4849,
            "buyer_lng": 78.4138,
            "max_distance_km": 4.0,
        },
    )
    assert near_resp.status_code == 200
    assert all(item["distance_km"] <= 4.0 for item in near_resp.json())


def test_paid_escrow_otp_dispatch_rating_and_refund_lifecycle(
    client: TestClient,
) -> None:
    """Test paid escrow hold -> OTP error -> in_transit -> OTP complete -> rating -> refund."""
    admin_token = client.post(
        "/api/auth/demo-login", json={"role": "admin"}
    ).json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    before_impact = client.get("/api/analytics/impact", headers=admin_headers).json()
    before_finance = client.get("/api/analytics/finance", headers=admin_headers).json()
    assert before_impact["completed_exchanges"] == 3
    assert before_impact["total_kg_diverted"] == 225.0
    assert len(before_finance["transactions"]) >= 4
    assert len(before_finance["users"]) >= 4

    buyer_login = client.post(
        "/api/auth/demo-login", json={"role": "buyer"}
    ).json()
    supplier_login = client.post(
        "/api/auth/demo-login", json={"role": "supplier"}
    ).json()
    agent_login = client.post(
        "/api/auth/demo-login", json={"role": "agent"}
    ).json()

    buyer_token = buyer_login["access_token"]
    supplier_token = supplier_login["access_token"]
    agent_token = agent_login["access_token"]
    agent_id = agent_login["user"]["id"]

    initial_buyer_wallet = buyer_login["user"]["wallet_balance_inr"]
    initial_supplier_wallet = supplier_login["user"]["wallet_balance_inr"]
    initial_supplier_rating = supplier_login["user"]["trust_rating"]
    initial_supplier_count = supplier_login["user"]["ratings_count"]

    # 1. Supplier creates a PAID packaging batch (40 kg @ Rs 10/kg = Rs 400)
    create_listing_resp = client.post(
        "/api/listings",
        headers={"Authorization": f"Bearer {supplier_token}"},
        json={
            "title": "Paid Corrugated Cartons Escrow Test",
            "material_type": "packaging",
            "quantity_kg": 40.0,
            "pricing_mode": "paid",
            "price_per_kg_inr": 10.0,
            "locality": "Madhapur",
            "latitude": 17.4483,
            "longitude": 78.3915,
            "expiry_hours": 168,
            "condition_notes": "Bundled dry B-flute boxes.",
        },
    )
    assert create_listing_resp.status_code == 201
    paid_listing = create_listing_resp.json()
    assert paid_listing["pricing_mode"] == "paid"
    assert paid_listing["price_per_kg_inr"] == 10.0

    # 2. Buyer reserves using EcoWallet -> deducts Rs 400 & creates escrow_hold TransactionLog
    req_resp = client.post(
        "/api/requests",
        headers={"Authorization": f"Bearer {buyer_token}"},
        json={
            "listing_id": paid_listing["id"],
            "requested_qty_kg": 40.0,
            "message": "Paying via EcoWallet Escrow.",
            "payment_method": "wallet",
        },
    )
    assert req_resp.status_code == 201
    req_data = req_resp.json()
    req_id = req_data["id"]
    assert req_data["total_amount_inr"] == 400.0
    assert req_data["platform_fee_inr"] == 20.0
    assert req_data["payment_status"] == "escrow_held"

    buyer_after_hold = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {buyer_token}"}
    ).json()
    assert buyer_after_hold["wallet_balance_inr"] == pytest.approx(
        initial_buyer_wallet - 400.0
    )

    # 3. Supplier accepts -> 4-digit OTP generated
    accept_resp = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {supplier_token}"},
        json={"status": "accepted"},
    )
    assert accept_resp.status_code == 200
    accepted = accept_resp.json()
    otp = accepted["pickup_otp"]
    assert otp is not None and len(otp) == 4 and otp.isdigit()
    assert accepted["delivery_stage"] == "accepted"

    # 4. Admin assigns EV Agent, then Agent marks in_transit
    assign_resp = client.patch(
        f"/api/requests/{req_id}/assign",
        headers=admin_headers,
        json={"agent_id": agent_id},
    )
    assert assign_resp.status_code == 200
    assert assign_resp.json()["assigned_agent_id"] == agent_id

    transit_resp = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {agent_token}"},
        json={"status": "in_transit"},
    )
    assert transit_resp.status_code == 200
    assert transit_resp.json()["delivery_stage"] == "in_transit"
    assert "EcoFleet" in transit_resp.json()["assigned_agent_name"]

    # 5. Wrong OTP MUST fail with 400
    wrong_otp = "0000" if otp != "0000" else "9999"
    bad_complete = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {agent_token}"},
        json={"status": "completed", "otp": wrong_otp},
    )
    assert bad_complete.status_code == 400
    assert "Invalid 4-digit Pickup OTP" in bad_complete.json()["detail"]

    # 6. Correct OTP completes exchange & releases net Rs 380 to Supplier wallet
    good_complete = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {agent_token}"},
        json={"status": "completed", "otp": otp},
    )
    assert good_complete.status_code == 200
    completed_req = good_complete.json()
    assert completed_req["status"] == "completed"
    assert completed_req["delivery_stage"] == "completed"
    assert completed_req["payment_status"] == "released"

    supplier_after_release = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {supplier_token}"}
    ).json()
    assert supplier_after_release["wallet_balance_inr"] == pytest.approx(
        initial_supplier_wallet + 380.0
    )

    # 7. Verify impact + financial ledger + CSV export (Admin only)
    after_impact = client.get("/api/analytics/impact", headers=admin_headers).json()
    assert after_impact["completed_exchanges"] == before_impact["completed_exchanges"] + 1
    assert after_impact["total_kg_diverted"] == pytest.approx(
        before_impact["total_kg_diverted"] + 40.0
    )

    after_finance = client.get("/api/analytics/finance", headers=admin_headers).json()
    assert after_finance["total_released_inr"] == pytest.approx(
        before_finance["total_released_inr"] + 380.0
    )
    assert after_finance["platform_revenue_inr"] == pytest.approx(
        before_finance["platform_revenue_inr"] + 20.0
    )

    csv_resp = client.get("/api/analytics/export-csv", headers=admin_headers)
    assert csv_resp.status_code == 200
    rows = list(csv.DictReader(io.StringIO(csv_resp.text)))
    assert len(rows) == after_impact["completed_exchanges"]

    # 8. Post-exchange quality rating updates Supplier trust_rating
    rate_resp = client.post(
        f"/api/requests/{req_id}/rate",
        headers={"Authorization": f"Bearer {buyer_token}"},
        json={"rating": 5, "feedback": "Super clean boxes, right on time!"},
    )
    assert rate_resp.status_code == 200
    assert rate_resp.json()["quality_rating"] == 5

    supplier_after_rate = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {supplier_token}"}
    ).json()
    expected_new_rating = round(
        ((initial_supplier_rating * initial_supplier_count) + 5.0)
        / (initial_supplier_count + 1),
        2,
    )
    assert supplier_after_rate["ratings_count"] == initial_supplier_count + 1
    assert supplier_after_rate["trust_rating"] == pytest.approx(expected_new_rating)

    # 9. Paid request rejection refunds Escrow 100% back to Buyer wallet
    refund_listing = client.post(
        "/api/listings",
        headers={"Authorization": f"Bearer {supplier_token}"},
        json={
            "title": "Paid Sawdust Refund Test",
            "material_type": "sawdust",
            "quantity_kg": 20.0,
            "pricing_mode": "paid",
            "price_per_kg_inr": 5.0,
            "locality": "Uppal",
            "latitude": 17.4058,
            "longitude": 78.5591,
            "expiry_hours": 240,
            "condition_notes": "Dry wood shavings.",
        },
    ).json()

    wallet_before_refund_req = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {buyer_token}"}
    ).json()["wallet_balance_inr"]

    refund_req = client.post(
        "/api/requests",
        headers={"Authorization": f"Bearer {buyer_token}"},
        json={
            "listing_id": refund_listing["id"],
            "requested_qty_kg": 20.0,
            "message": "Testing escrow refund on rejection.",
            "payment_method": "wallet",
        },
    ).json()
    assert refund_req["total_amount_inr"] == 100.0

    wallet_during_hold = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {buyer_token}"}
    ).json()["wallet_balance_inr"]
    assert wallet_during_hold == pytest.approx(wallet_before_refund_req - 100.0)

    reject_resp = client.patch(
        f"/api/requests/{refund_req['id']}/status",
        headers={"Authorization": f"Bearer {supplier_token}"},
        json={"status": "rejected"},
    )
    assert reject_resp.status_code == 200
    assert reject_resp.json()["status"] == "rejected"
    assert reject_resp.json()["payment_status"] == "refunded"

    wallet_after_refund = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {buyer_token}"}
    ).json()["wallet_balance_inr"]
    assert wallet_after_refund == pytest.approx(wallet_before_refund_req)

    # 10. Listing edit & delete check (authenticated supplier)
    patch_listing_resp = client.patch(
        f"/api/listings/{refund_listing['id']}",
        headers={"Authorization": f"Bearer {supplier_token}"},
        json={"quantity_kg": 25.0, "price_per_kg_inr": 6.0},
    )
    assert patch_listing_resp.status_code == 200
    assert patch_listing_resp.json()["quantity_kg"] == 25.0
    assert patch_listing_resp.json()["price_per_kg_inr"] == 6.0

    del_resp = client.delete(
        f"/api/listings/{refund_listing['id']}",
        headers={"Authorization": f"Bearer {supplier_token}"},
    )
    assert del_resp.status_code == 200
    assert del_resp.json() == {"deleted": True, "id": refund_listing["id"]}


def test_websocket_live_stream_and_watchdog(client: TestClient) -> None:
    """Verify /ws/live requires JWT, emits heartbeat, broadcasts live, and expires overdue."""
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/live"):
            pass

    supplier_token = client.post(
        "/api/auth/demo-login", json={"role": "supplier"}
    ).json()["access_token"]

    with client.websocket_connect(f"/ws/live?token={supplier_token}") as websocket:
        initial = websocket.receive_json()
        assert initial["type"] == "watchdog_heartbeat"
        assert "urgent_count" in initial
        assert initial["timestamp"].endswith("Z")

        ws_listing_resp = client.post(
            "/api/listings",
            headers={"Authorization": f"Bearer {supplier_token}"},
            json={
                "title": "WebSocket Broadcast Packaging Batch",
                "material_type": "packaging",
                "quantity_kg": 22.0,
                "pricing_mode": "paid",
                "price_per_kg_inr": 8.0,
                "supplier_name": "Demo WS Packaging",
                "locality": "Gachibowli",
                "latitude": 17.4401,
                "longitude": 78.3489,
                "expiry_hours": 200,
                "condition_notes": "Clean folded cartons.",
            },
        )
        assert ws_listing_resp.status_code == 201

        event_msg = websocket.receive_json()
        assert event_msg["type"] == "listing_created"
        assert event_msg["timestamp"].endswith("Z")

        db = SessionLocal()
        try:
            expired_candidate = WasteListing(
                title="Overdue Food Scraps Test",
                material_type="food_scraps",
                quantity_kg=10.0,
                pricing_mode="free",
                price_per_kg_inr=0.0,
                supplier_name="Demo Expiry Cafe",
                locality="Kukatpally",
                latitude=17.4948,
                longitude=78.3996,
                expires_at=utc_now_naive() - timedelta(minutes=5),
                condition_notes="Past cutoff.",
                status="available",
                is_demo_data=False,
            )
            db.add(expired_candidate)
            db.commit()
            expired_id = expired_candidate.id
        finally:
            db.close()

        tick_result = client.portal.call(process_expiry_watchdog_tick)
        assert tick_result["expired_count"] >= 1

        expired_msg = websocket.receive_json()
        assert expired_msg["type"] == "listing_expired"
        assert expired_msg["payload"]["listing_id"] == expired_id
        assert expired_msg["timestamp"].endswith("Z")

        heartbeat_msg = websocket.receive_json()
        assert heartbeat_msg["type"] == "watchdog_heartbeat"
        assert heartbeat_msg["timestamp"].endswith("Z")


def test_spoilage_auto_drop_pricing_and_discounted_checkout(client: TestClient) -> None:
    """Verify auto-drop reverse pricing tiers and discounted escrow checkout."""
    supplier_token = client.post(
        "/api/auth/demo-login", json={"role": "supplier"}
    ).json()["access_token"]
    buyer_login = client.post(
        "/api/auth/demo-login", json={"role": "buyer"}
    ).json()
    buyer_token = buyer_login["access_token"]

    # <= 2h paid listing -> AUTO FREE RESCUE (100% off -> Rs 0/kg)
    rescue_listing = client.post(
        "/api/listings",
        headers={"Authorization": f"Bearer {supplier_token}"},
        json={
            "title": "Auto Free Rescue Food Scraps",
            "material_type": "food_scraps",
            "quantity_kg": 15.0,
            "pricing_mode": "paid",
            "price_per_kg_inr": 6.0,
            "locality": "Kukatpally",
            "latitude": 17.4948,
            "longitude": 78.3996,
            "expiry_hours": 1.8,
            "condition_notes": "Clean coffee & fruit peels.",
        },
    ).json()
    assert rescue_listing["base_price_per_kg_inr"] == 6.0
    assert rescue_listing["effective_price_per_kg_inr"] == 0.0
    assert rescue_listing["discount_percent"] == 100
    assert rescue_listing["pricing_tier"] == "free_rescue"

    rescue_req = client.post(
        "/api/requests",
        headers={"Authorization": f"Bearer {buyer_token}"},
        json={
            "listing_id": rescue_listing["id"],
            "requested_qty_kg": 15.0,
            "message": "Rescuing free before expiry.",
            "payment_method": "wallet",
        },
    )
    assert rescue_req.status_code == 201
    assert rescue_req.json()["total_amount_inr"] == 0.0
    assert rescue_req.json()["payment_status"] == "not_required"

    # <= 6h paid listing -> FLASH DROP (-50% off -> Rs 4/kg from Rs 8/kg)
    flash_listing = client.post(
        "/api/listings",
        headers={"Authorization": f"Bearer {supplier_token}"},
        json={
            "title": "Flash Drop 50% Bakery Scraps",
            "material_type": "food_scraps",
            "quantity_kg": 10.0,
            "pricing_mode": "paid",
            "price_per_kg_inr": 8.0,
            "locality": "Miyapur",
            "latitude": 17.4969,
            "longitude": 78.3748,
            "expiry_hours": 4.5,
            "condition_notes": "Day-old bread trimmings.",
        },
    ).json()
    assert flash_listing["base_price_per_kg_inr"] == 8.0
    assert flash_listing["effective_price_per_kg_inr"] == 4.0
    assert flash_listing["discount_percent"] == 50
    assert flash_listing["pricing_tier"] == "flash_drop_50"

    wallet_before = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {buyer_token}"}
    ).json()["wallet_balance_inr"]

    flash_req = client.post(
        "/api/requests",
        headers={"Authorization": f"Bearer {buyer_token}"},
        json={
            "listing_id": flash_listing["id"],
            "requested_qty_kg": 10.0,
            "message": "Paying 50% discounted flash price.",
            "payment_method": "wallet",
        },
    )
    assert flash_req.status_code == 201
    assert flash_req.json()["total_amount_inr"] == 40.0
    assert flash_req.json()["payment_status"] == "escrow_held"

    wallet_after = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {buyer_token}"}
    ).json()["wallet_balance_inr"]
    assert wallet_after == pytest.approx(wallet_before - 40.0)


def test_milk_run_clusters_claim_and_quick_templates(client: TestClient) -> None:
    """Verify GET /clusters, atomic POST /clusters/claim, and GET /quick-templates."""
    supplier_token = client.post(
        "/api/auth/demo-login", json={"role": "supplier"}
    ).json()["access_token"]
    buyer_token = client.post(
        "/api/auth/demo-login", json={"role": "buyer"}
    ).json()["access_token"]

    templates_resp = client.get(
        "/api/listings/quick-templates",
        headers={"Authorization": f"Bearer {supplier_token}"},
    )
    assert templates_resp.status_code == 200
    tpl_body = templates_resp.json()
    assert tpl_body["streak_days"] >= 1
    assert len(tpl_body["templates"]) == 3

    clusters_resp = client.get(
        "/api/listings/clusters",
        headers={"Authorization": f"Bearer {buyer_token}"},
        params={"buyer_lat": 17.4849, "buyer_lng": 78.4138, "radius_km": 3.5},
    )
    assert clusters_resp.status_code == 200
    clusters = clusters_resp.json()
    assert len(clusters) >= 1

    target_cluster = clusters[0]
    assert target_cluster["stop_count"] >= 2
    assert target_cluster["bundled_route_km"] > 0
    assert target_cluster["fuel_saved_pct"] >= 15
    assert len(target_cluster["stops"]) == target_cluster["stop_count"]

    claim_resp = client.post(
        "/api/listings/clusters/claim",
        headers={"Authorization": f"Bearer {buyer_token}"},
        json={
            "listing_ids": target_cluster["listing_ids"],
            "payment_method": "upi_demo",
            "message": "Claiming bundled EV Milk-Run stops.",
        },
    )
    assert claim_resp.status_code == 201
    claim_body = claim_resp.json()
    assert claim_body["claimed_count"] == target_cluster["stop_count"]
    assert len(claim_body["request_ids"]) == target_cluster["stop_count"]


def test_rbac_security_boundaries_and_portal_login(client: TestClient) -> None:
    """Verify role isolation, unauthenticated blocks, registration rules, and suspension."""
    # 1. Unauthenticated access must fail with 401 on protected routes
    for path in (
        "/api/listings",
        "/api/listings/clusters",
        "/api/listings/quick-templates",
        "/api/requests",
        "/api/analytics/overview",
        "/api/analytics/impact",
        "/api/analytics/finance",
        "/api/analytics/my-wallet",
        "/api/analytics/export-csv",
        "/api/admin/users",
    ):
        assert client.get(path).status_code == 401

    assert (
        client.post(
            "/api/listings",
            json={
                "title": "Unauth Block",
                "material_type": "food_scraps",
                "quantity_kg": 10,
                "locality": "Kukatpally",
                "latitude": 17.48,
                "longitude": 78.41,
                "expiry_hours": 12,
            },
        ).status_code
        == 401
    )

    # 2. Cannot self-register as admin or agent
    for forbidden_role in ("admin", "agent"):
        reg = client.post(
            "/api/auth/register",
            json={
                "name": "Sneaky User",
                "email": f"sneaky_{forbidden_role}@test.com",
                "password": "password123",
                "role": forbidden_role,
                "locality": "Madhapur",
                "latitude": 17.44,
                "longitude": 78.39,
            },
        )
        assert reg.status_code == 403
        assert "provisioned by an administrator" in reg.json()["detail"]

    # 3. Portal login mismatch check (supplier cannot log into admin portal)
    mismatch = client.post(
        "/api/auth/login",
        json={
            "email": "supplier@ecoconnect.demo",
            "password": "demo123",
            "expected_role": "admin",
        },
    )
    assert mismatch.status_code == 403

    buyer_tok = client.post("/api/auth/demo-login", json={"role": "buyer"}).json()[
        "access_token"
    ]
    supplier_tok = client.post("/api/auth/demo-login", json={"role": "supplier"}).json()[
        "access_token"
    ]
    agent_tok = client.post("/api/auth/demo-login", json={"role": "agent"}).json()[
        "access_token"
    ]
    admin_tok = client.post("/api/auth/demo-login", json={"role": "admin"}).json()[
        "access_token"
    ]

    # 4. Cross-role isolation checks
    # Supplier cannot view admin endpoints or receiver clusters
    assert (
        client.get(
            "/api/analytics/finance",
            headers={"Authorization": f"Bearer {supplier_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/analytics/overview",
            headers={"Authorization": f"Bearer {supplier_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/admin/users",
            headers={"Authorization": f"Bearer {supplier_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/listings/clusters",
            headers={"Authorization": f"Bearer {supplier_tok}"},
        ).status_code
        == 403
    )

    # Receiver cannot publish/manage listings or view admin finance
    assert (
        client.post(
            "/api/listings",
            headers={"Authorization": f"Bearer {buyer_tok}"},
            json={
                "title": "Buyer Forbidden Publish",
                "material_type": "sawdust",
                "quantity_kg": 10,
                "locality": "Madhapur",
                "latitude": 17.44,
                "longitude": 78.39,
                "expiry_hours": 48,
            },
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/listings",
            headers={"Authorization": f"Bearer {buyer_tok}"},
            params={"status": "all"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/analytics/finance",
            headers={"Authorization": f"Bearer {buyer_tok}"},
        ).status_code
        == 403
    )

    # EV Agent cannot browse marketplace, create requests, publish, or access finance
    assert (
        client.get(
            "/api/listings",
            headers={"Authorization": f"Bearer {agent_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/analytics/finance",
            headers={"Authorization": f"Bearer {agent_tok}"},
        ).status_code
        == 403
    )

    # Personal wallet works for non-admins without exposing admin ledger
    assert (
        client.get(
            "/api/analytics/my-wallet",
            headers={"Authorization": f"Bearer {supplier_tok}"},
        ).status_code
        == 200
    )

    # 5. Admin provisions second supplier + tests cross-supplier listing isolation + suspend
    supp2 = client.post(
        "/api/auth/register",
        json={
            "name": "Second Vendor Cafe",
            "email": "vendor2@hyderabad.test",
            "password": "password123",
            "role": "supplier",
            "locality": "Madhapur",
            "latitude": 17.4483,
            "longitude": 78.3915,
        },
    ).json()
    supp2_tok = supp2["access_token"]
    supp2_id = supp2["user"]["id"]

    supp2_listing = client.post(
        "/api/listings",
        headers={"Authorization": f"Bearer {supp2_tok}"},
        json={
            "title": "Vendor2 Isolated Batch",
            "material_type": "food_scraps",
            "quantity_kg": 12.0,
            "locality": "Madhapur",
            "latitude": 17.4483,
            "longitude": 78.3915,
            "expiry_hours": 10,
        },
    ).json()

    assert (
        client.delete(
            f"/api/listings/{supp2_listing['id']}",
            headers={"Authorization": f"Bearer {supplier_tok}"},
        ).status_code
        == 403
    )

    # Admin suspends Second Vendor -> cannot log in or call /me
    suspend_resp = client.patch(
        f"/api/admin/users/{supp2_id}",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"is_active": False},
    )
    assert suspend_resp.status_code == 200
    assert suspend_resp.json()["is_active"] is False

    assert (
        client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {supp2_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "vendor2@hyderabad.test", "password": "password123"},
        ).status_code
        == 403
    )


def test_admin_agent_assignment_and_five_stage_agent_workflow(
    client: TestClient,
) -> None:
    """Test Admin assigning an EV Agent + all 5 EV Agent delivery stages + OTP verify."""
    supplier_tok = client.post("/api/auth/demo-login", json={"role": "supplier"}).json()[
        "access_token"
    ]
    buyer_tok = client.post("/api/auth/demo-login", json={"role": "buyer"}).json()[
        "access_token"
    ]
    agent_login = client.post("/api/auth/demo-login", json={"role": "agent"}).json()
    agent_tok = agent_login["access_token"]
    agent_id = agent_login["user"]["id"]
    admin_tok = client.post("/api/auth/demo-login", json={"role": "admin"}).json()[
        "access_token"
    ]

    listing = client.post(
        "/api/listings",
        headers={"Authorization": f"Bearer {supplier_tok}"},
        json={
            "title": "Five-Stage EV Dispatch Test Batch",
            "material_type": "food_scraps",
            "quantity_kg": 18.0,
            "locality": "Madhapur",
            "latitude": 17.4483,
            "longitude": 78.3915,
            "expiry_hours": 10,
        },
    ).json()

    req = client.post(
        "/api/requests",
        headers={"Authorization": f"Bearer {buyer_tok}"},
        json={
            "listing_id": listing["id"],
            "requested_qty_kg": 18.0,
            "message": "Ready for EV pickup.",
        },
    ).json()
    req_id = req["id"]

    # Supplier accepts -> OTP issued
    acc = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {supplier_token if False else supplier_tok}"},
        json={"status": "accepted"},
    ).json()
    otp = acc["pickup_otp"]
    assert len(otp) == 4

    # Provision a second EV Agent; when Admin assigns Agent 1, Agent 2 gets 403
    second_agent = client.post(
        "/api/admin/users",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "name": "Second EV Driver",
            "email": "agent2@ecoconnect.test",
            "password": "password123",
            "role": "agent",
            "locality": "Kukatpally",
        },
    ).json()
    agent2_tok = client.post(
        "/api/auth/login",
        json={"email": "agent2@ecoconnect.test", "password": "password123"},
    ).json()["access_token"]

    # Admin assigns Agent 1
    assign = client.patch(
        f"/api/requests/{req_id}/assign",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"agent_id": agent_id},
    )
    assert assign.status_code == 200
    assert assign.json()["assigned_agent_id"] == agent_id

    # Agent 2 (unassigned) cannot tamper with Agent 1's assigned delivery
    assert (
        client.patch(
            f"/api/requests/{req_id}/status",
            headers={"Authorization": f"Bearer {agent2_tok}"},
            json={"status": "arrived_at_supplier"},
        ).status_code
        == 403
    )

    # Stage 1 -> Stage 2: START PICKUP
    s2 = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {agent_tok}"},
        json={"status": "arrived_at_supplier"},
    )
    assert s2.status_code == 200
    assert s2.json()["delivery_stage"] == "arrived_at_supplier"

    # Stage 2 -> Stage 3: CONFIRM COLLECTION
    s3 = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {agent_tok}"},
        json={"status": "in_transit"},
    )
    assert s3.status_code == 200
    assert s3.json()["delivery_stage"] == "in_transit"

    # Stage 3 -> Stage 4: START DELIVERY
    s4 = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {agent_tok}"},
        json={"status": "arrived_at_receiver"},
    )
    assert s4.status_code == 200
    assert s4.json()["delivery_stage"] == "arrived_at_receiver"

    # Cannot complete before verifying OTP
    assert (
        client.patch(
            f"/api/requests/{req_id}/status",
            headers={"Authorization": f"Bearer {agent_tok}"},
            json={"status": "completed"},
        ).status_code
        == 400
    )

    # Stage 4 -> Stage 5: VERIFY OTP
    s5 = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {agent_tok}"},
        json={"status": "otp_verified", "otp": otp},
    )
    assert s5.status_code == 200
    assert s5.json()["delivery_stage"] == "otp_verified"

    # Stage 5 -> COMPLETE DELIVERY
    done = client.patch(
        f"/api/requests/{req_id}/status",
        headers={"Authorization": f"Bearer {agent_tok}"},
        json={"status": "completed"},
    )
    assert done.status_code == 200
    assert done.json()["status"] == "completed"
    assert done.json()["delivery_stage"] == "completed"

    overview = client.get(
        "/api/analytics/overview",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert overview.status_code == 200
    ov = overview.json()
    assert ov["active_suppliers"] >= 1
    assert ov["active_receivers"] >= 1
    assert ov["active_agents"] >= 1
    assert ov["total_waste_diverted_kg"] > 0

    # Also verify 3-stage open EV Agent workflow (accepted -> in_transit -> completed with OTP)
    open_listing = client.post(
        "/api/listings",
        headers={"Authorization": f"Bearer {supplier_tok}"},
        json={
            "title": "Open EV 3-Stage Test Batch",
            "material_type": "food_scraps",
            "quantity_kg": 15.0,
            "locality": "Madhapur",
            "latitude": 17.4483,
            "longitude": 78.3915,
            "expiry_hours": 8,
        },
    ).json()
    open_req = client.post(
        "/api/requests",
        headers={"Authorization": f"Bearer {buyer_tok}"},
        json={"listing_id": open_listing["id"], "requested_qty_kg": 15.0},
    ).json()
    open_acc = client.patch(
        f"/api/requests/{open_req['id']}/status",
        headers={"Authorization": f"Bearer {supplier_tok}"},
        json={"status": "accepted"},
    ).json()
    open_transit = client.patch(
        f"/api/requests/{open_req['id']}/status",
        headers={"Authorization": f"Bearer {agent_tok}"},
        json={"status": "in_transit"},
    )
    assert open_transit.status_code == 200
    assert open_transit.json()["assigned_agent_id"] == agent_id
    open_done = client.patch(
        f"/api/requests/{open_req['id']}/status",
        headers={"Authorization": f"Bearer {agent_tok}"},
        json={"status": "completed", "otp": open_acc["pickup_otp"]},
    )
    assert open_done.status_code == 200
    assert open_done.json()["status"] == "completed"


def test_demo_accounts_resync_password_from_legacy_db(client: TestClient) -> None:
    """Ensure startup seeding repairs legacy demo hashes so email/password login always works."""
    from app.auth import hash_password
    from app.database import SessionLocal
    from app.main import _seed_demo_data
    from app.models import User

    db = SessionLocal()
    try:
        for email in (
            "buyer@ecoconnect.demo",
            "supplier@ecoconnect.demo",
            "admin@ecoconnect.demo",
        ):
            user = db.query(User).filter(User.email == email).first()
            assert user is not None
            user.password_hash = hash_password("demo1234")
        db.commit()
    finally:
        db.close()

    _seed_demo_data()

    for role, email in (
        ("buyer", "buyer@ecoconnect.demo"),
        ("supplier", "supplier@ecoconnect.demo"),
        ("agent", "agent@ecoconnect.demo"),
        ("admin", "admin@ecoconnect.demo"),
    ):
        resp = client.post(
            "/api/auth/login",
            json={
                "email": f"  {email.upper()} ",
                "password": "demo123",
                "expected_role": role,
            },
        )
        assert resp.status_code == 200, f"Login failed for {email}: {resp.text}"
        assert resp.json()["user"]["role"] == role
