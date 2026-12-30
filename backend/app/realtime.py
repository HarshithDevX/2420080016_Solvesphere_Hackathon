"""Real-time WebSocket connection manager, audit persistence, and expiry watchdog."""

import asyncio
import logging
from datetime import timedelta
from typing import Any, Optional

from fastapi import WebSocket
from sqlalchemy.orm import Session

from .database import SessionLocal, to_naive_utc, to_utc_z, utc_now_naive
from .models import ActivityEvent, WasteListing

logger = logging.getLogger("ecoconnect.realtime")


class ConnectionManager:
    """Manages active /ws/live WebSocket clients and safe JSON broadcasts."""

    def __init__(self) -> None:
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        """Accept and register a new WebSocket connection."""
        await websocket.accept()
        if websocket not in self.active_connections:
            self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        """Remove a WebSocket connection if present."""
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict[str, Any]) -> None:
        """Broadcast a JSON message safely to all connected WebSocket clients."""
        stale_connections: list[WebSocket] = []
        for connection in list(self.active_connections):
            try:
                await connection.send_json(message)
            except Exception:
                stale_connections.append(connection)

        for stale in stale_connections:
            self.disconnect(stale)


manager = ConnectionManager()


async def record_and_broadcast(
    db: Session,
    event_type: str,
    summary: str,
    material_type: Optional[str] = None,
    quantity_kg: Optional[float] = None,
    payload: Optional[dict[str, Any]] = None,
) -> ActivityEvent:
    """Persist an ActivityEvent in SQLite and broadcast it to all /ws/live clients."""
    event = ActivityEvent(
        event_type=event_type,
        summary=summary,
        material_type=material_type,
        quantity_kg=float(quantity_kg) if quantity_kg is not None else None,
    )
    db.add(event)
    db.commit()
    db.refresh(event)

    message = {
        "id": event.id,
        "type": event_type,
        "summary": summary,
        "material_type": event.material_type,
        "quantity_kg": event.quantity_kg,
        "timestamp": to_utc_z(event.created_at),
        "payload": payload or {},
    }
    await manager.broadcast(message)
    return event


def count_urgent_listings(db: Optional[Session] = None) -> int:
    """Count currently available listings expiring within the next 6 hours."""
    owns_session = db is None
    session = db if db is not None else SessionLocal()
    try:
        now = utc_now_naive()
        urgent_cutoff = now + timedelta(hours=6)
        available = (
            session.query(WasteListing)
            .filter(WasteListing.status == "available")
            .all()
        )
        return sum(
            1
            for item in available
            if now < to_naive_utc(item.expires_at) <= urgent_cutoff
        )
    finally:
        if owns_session:
            session.close()


async def process_expiry_watchdog_tick() -> dict[str, int]:
    """Expire overdue available listings and emit a watchdog_heartbeat."""
    db = SessionLocal()
    try:
        now = utc_now_naive()
        urgent_cutoff = now + timedelta(hours=6)
        available_listings = (
            db.query(WasteListing)
            .filter(WasteListing.status == "available")
            .all()
        )

        expired_count = 0
        urgent_count = 0

        for listing in available_listings:
            expires_at = to_naive_utc(listing.expires_at)
            if expires_at <= now:
                listing.status = "expired"
                db.commit()
                expired_count += 1
                await record_and_broadcast(
                    db=db,
                    event_type="listing_expired",
                    summary=f"Batch expired: {listing.title} ({listing.locality})",
                    material_type=listing.material_type,
                    quantity_kg=listing.quantity_kg,
                    payload={"listing_id": listing.id, "locality": listing.locality},
                )
            elif expires_at <= urgent_cutoff:
                urgent_count += 1

        await manager.broadcast(
            {
                "type": "watchdog_heartbeat",
                "urgent_count": urgent_count,
                "timestamp": to_utc_z(now),
            }
        )
        return {"expired_count": expired_count, "urgent_count": urgent_count}
    finally:
        db.close()


async def expiry_watchdog_loop(interval_seconds: int = 15) -> None:
    """Periodically check for expired listings and broadcast live heartbeats."""
    while True:
        await asyncio.sleep(interval_seconds)
        try:
            await process_expiry_watchdog_tick()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.exception("Expiry watchdog tick failed: %s", exc)
