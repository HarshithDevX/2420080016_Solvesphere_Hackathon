"""Geospatial matching, dynamic expiry scoring, and spoilage auto-drop pricing."""

import math
from datetime import datetime, timedelta
from typing import Any, Optional

from ..database import to_naive_utc, utc_now_naive
from .impact_calc import calculate_co2e_avoided

EARTH_RADIUS_KM = 6371.0


def _read_field(listing: Any, field: str, default: Any = None) -> Any:
    """Read an attribute or dictionary key uniformly from a listing object."""
    if isinstance(listing, dict):
        return listing.get(field, default)
    return getattr(listing, field, default)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers (rounded to 2 decimals)."""
    lat1_rad = math.radians(lat1)
    lon1_rad = math.radians(lon1)
    lat2_rad = math.radians(lat2)
    lon2_rad = math.radians(lon2)

    dlat = lat2_rad - lat1_rad
    dlon = lon2_rad - lon1_rad

    sin_dlat = math.sin(dlat / 2.0)
    sin_dlon = math.sin(dlon / 2.0)
    a = (
        sin_dlat * sin_dlat
        + math.cos(lat1_rad) * math.cos(lat2_rad) * sin_dlon * sin_dlon
    )
    a_clamped = min(1.0, max(0.0, a))
    c = 2.0 * math.atan2(math.sqrt(a_clamped), math.sqrt(1.0 - a_clamped))
    return round(EARTH_RADIUS_KM * c, 2)


def compute_hours_remaining(
    expires_at: datetime | str, reference_now: Optional[datetime] = None
) -> float:
    """Compute remaining usable hours from naive UTC expires_at - utc_now_naive()."""
    now = to_naive_utc(reference_now) if reference_now is not None else utc_now_naive()
    if isinstance(expires_at, str):
        parsed = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
    else:
        parsed = expires_at
    delta_seconds = (to_naive_utc(parsed) - now).total_seconds()
    return max(0.0, round(delta_seconds / 3600.0, 2))


def classify_urgency(hours_remaining: float) -> str:
    """Classify listing urgency tier based on hours remaining."""
    if hours_remaining <= 0:
        return "expired"
    if hours_remaining <= 6:
        return "critical"
    if hours_remaining <= 24:
        return "high"
    if hours_remaining <= 96:
        return "moderate"
    return "low"


def compute_spoilage_pricing(
    pricing_mode: str, base_price_per_kg_inr: float, hours_remaining: float
) -> dict[str, Any]:
    """Compute reverse-pricing auto-drop tier as expiry approaches."""
    base_price = round(float(base_price_per_kg_inr or 0.0), 2)
    if str(pricing_mode).strip().lower() == "free" or base_price <= 0.0:
        return {
            "base_price_per_kg_inr": base_price,
            "effective_price_per_kg_inr": 0.0,
            "discount_percent": 0,
            "pricing_tier": "free_donation",
        }

    if hours_remaining <= 2.0:
        return {
            "base_price_per_kg_inr": base_price,
            "effective_price_per_kg_inr": 0.0,
            "discount_percent": 100,
            "pricing_tier": "free_rescue",
        }
    if hours_remaining <= 6.0:
        return {
            "base_price_per_kg_inr": base_price,
            "effective_price_per_kg_inr": round(base_price * 0.50, 2),
            "discount_percent": 50,
            "pricing_tier": "flash_drop_50",
        }
    if hours_remaining <= 12.0:
        return {
            "base_price_per_kg_inr": base_price,
            "effective_price_per_kg_inr": round(base_price * 0.75, 2),
            "discount_percent": 25,
            "pricing_tier": "early_drop_25",
        }
    return {
        "base_price_per_kg_inr": base_price,
        "effective_price_per_kg_inr": round(base_price, 2),
        "discount_percent": 0,
        "pricing_tier": "standard",
    }


def _compute_proximity_score(distance_km: float) -> float:
    """Return 0-100 proximity score (100 at <=2 km, linear decay to 0 at 25 km)."""
    if distance_km <= 2.0:
        return 100.0
    if distance_km >= 25.0:
        return 0.0
    return 100.0 * (1.0 - (distance_km - 2.0) / 23.0)


def _compute_urgency_score(hours_remaining: float) -> float:
    """Return 0-100 urgency score using tiered remaining-hours thresholds."""
    if hours_remaining <= 6.0:
        return 100.0
    if hours_remaining <= 24.0:
        return 80.0
    if hours_remaining <= 72.0:
        return 50.0
    if hours_remaining <= 168.0:
        return 25.0
    return 10.0


def _compute_fit_score(
    material_type: str, preferred_material: Optional[str]
) -> float:
    """Return 0-100 material preference fit score."""
    if preferred_material:
        normalized_pref = preferred_material.strip().lower()
        return 100.0 if material_type == normalized_pref else 20.0
    return 50.0


def _build_match_reason(
    distance_km: float,
    hours_remaining: float,
    urgency_level: str,
    material_type: str,
    preferred_material: Optional[str],
    pricing_tier: str,
) -> str:
    """Format concise human-readable match explanation joined with ' • '."""
    parts = [f"{distance_km:.1f} km away"]

    if urgency_level == "expired":
        parts.append("Expired (0.0h left)")
    elif urgency_level == "critical":
        parts.append(f"Critical expiry ({hours_remaining:.1f}h left)")
    elif urgency_level == "high":
        parts.append(f"High urgency ({hours_remaining:.1f}h left)")
    elif urgency_level == "moderate":
        days = max(1, round(hours_remaining / 24.0))
        parts.append(f"Use within {days}d")
    else:
        days = max(1, round(hours_remaining / 24.0))
        parts.append(f"Stable stock ({days}d)")

    if pricing_tier == "free_rescue":
        parts.append("Auto Free Rescue")
    elif pricing_tier == "flash_drop_50":
        parts.append("-50% Flash Drop")
    elif pricing_tier == "early_drop_25":
        parts.append("-25% Early Drop")

    if preferred_material and material_type == preferred_material.strip().lower():
        parts.append("Matches preferred material")

    return " • ".join(parts)


def score_listing(
    listing: Any,
    buyer_lat: float,
    buyer_lng: float,
    preferred_material: Optional[str] = None,
) -> dict[str, Any]:
    """Score a waste listing dynamically with spoilage auto-drop pricing."""
    listing_lat = float(_read_field(listing, "latitude"))
    listing_lng = float(_read_field(listing, "longitude"))
    material_type = str(_read_field(listing, "material_type")).strip().lower()
    quantity_kg = float(_read_field(listing, "quantity_kg"))
    pricing_mode = str(_read_field(listing, "pricing_mode", "free"))
    base_price = float(_read_field(listing, "price_per_kg_inr", 0.0))

    expires_at = _read_field(listing, "expires_at")
    if expires_at is not None:
        hours_remaining = compute_hours_remaining(expires_at)
    else:
        fallback_hours = float(_read_field(listing, "expiry_hours", 24.0))
        hours_remaining = compute_hours_remaining(
            utc_now_naive() + timedelta(hours=fallback_hours)
        )

    distance_km = haversine_km(buyer_lat, buyer_lng, listing_lat, listing_lng)
    urgency_level = classify_urgency(hours_remaining)
    pricing = compute_spoilage_pricing(pricing_mode, base_price, hours_remaining)

    proximity_score = _compute_proximity_score(distance_km)
    urgency_score = _compute_urgency_score(hours_remaining)
    fit_score = _compute_fit_score(material_type, preferred_material)

    match_score = int(
        round(0.45 * proximity_score + 0.35 * urgency_score + 0.20 * fit_score)
    )
    match_score = max(0, min(100, match_score))

    match_reason = _build_match_reason(
        distance_km=distance_km,
        hours_remaining=hours_remaining,
        urgency_level=urgency_level,
        material_type=material_type,
        preferred_material=preferred_material,
        pricing_tier=pricing["pricing_tier"],
    )
    estimated_co2e_kg = calculate_co2e_avoided(material_type, quantity_kg)

    return {
        "distance_km": distance_km,
        "hours_remaining": hours_remaining,
        "urgency_level": urgency_level,
        "match_score": match_score,
        "match_reason": match_reason,
        "estimated_co2e_kg": estimated_co2e_kg,
        **pricing,
    }
