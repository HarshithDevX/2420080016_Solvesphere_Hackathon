"""Smart Street-Cluster 'Milk-Run' geographic pooling engine for EcoConnect."""

from typing import Any

from .matcher import haversine_km

MAX_STOPS_PER_CLUSTER = 4


def _read_attr(obj: Any, key: str) -> Any:
    """Read an attribute or dictionary key uniformly from an enriched listing."""
    if isinstance(obj, dict):
        return obj[key]
    return getattr(obj, key)


def _order_nearest_neighbor(
    stops: list[Any], start_lat: float, start_lng: float
) -> list[Any]:
    """Order cluster stops using greedy nearest-neighbor starting at buyer location."""
    remaining = list(stops)
    ordered: list[Any] = []
    curr_lat, curr_lng = start_lat, start_lng

    while remaining:
        closest_idx = 0
        closest_dist = float("inf")
        for idx, candidate in enumerate(remaining):
            d = haversine_km(
                curr_lat,
                curr_lng,
                float(_read_attr(candidate, "latitude")),
                float(_read_attr(candidate, "longitude")),
            )
            if d < closest_dist:
                closest_dist = d
                closest_idx = idx
        chosen = remaining.pop(closest_idx)
        ordered.append(chosen)
        curr_lat = float(_read_attr(chosen, "latitude"))
        curr_lng = float(_read_attr(chosen, "longitude"))

    return ordered


def _format_cluster_name(ordered_stops: list[Any]) -> str:
    """Build a readable route title from unique stop localities."""
    unique_localities: list[str] = []
    for stop in ordered_stops:
        loc = str(_read_attr(stop, "locality")).strip()
        if loc not in unique_localities:
            unique_localities.append(loc)

    if len(unique_localities) == 1:
        return f"{unique_localities[0]} Local Milk-Run"
    return f"{'–'.join(unique_localities[:3])} Milk-Run"


def build_milk_run_clusters(
    enriched_listings: list[Any],
    buyer_lat: float,
    buyer_lng: float,
    radius_km: float = 3.5,
) -> list[dict[str, Any]]:
    """Group nearby available listings into multi-stop Milk-Run pooling routes."""
    candidates = [
        item
        for item in enriched_listings
        if str(_read_attr(item, "status")) == "available"
        and float(_read_attr(item, "hours_remaining")) > 0.0
    ]
    candidates.sort(
        key=lambda item: (
            float(_read_attr(item, "hours_remaining")),
            float(_read_attr(item, "distance_km")),
        )
    )

    used_ids: set[int] = set()
    clusters: list[dict[str, Any]] = []
    cluster_seq = 1

    for anchor in candidates:
        anchor_id = int(_read_attr(anchor, "id"))
        if anchor_id in used_ids:
            continue

        group = [anchor]
        anchor_lat = float(_read_attr(anchor, "latitude"))
        anchor_lng = float(_read_attr(anchor, "longitude"))

        nearby_candidates = []
        for candidate in candidates:
            cand_id = int(_read_attr(candidate, "id"))
            if cand_id == anchor_id or cand_id in used_ids:
                continue
            dist_to_anchor = haversine_km(
                anchor_lat,
                anchor_lng,
                float(_read_attr(candidate, "latitude")),
                float(_read_attr(candidate, "longitude")),
            )
            if dist_to_anchor <= radius_km:
                nearby_candidates.append((dist_to_anchor, candidate))

        nearby_candidates.sort(key=lambda pair: pair[0])

        for _, candidate in nearby_candidates:
            if len(group) >= MAX_STOPS_PER_CLUSTER:
                break
            cand_lat = float(_read_attr(candidate, "latitude"))
            cand_lng = float(_read_attr(candidate, "longitude"))
            within_all = all(
                haversine_km(
                    cand_lat,
                    cand_lng,
                    float(_read_attr(member, "latitude")),
                    float(_read_attr(member, "longitude")),
                )
                <= radius_km
                for member in group
            )
            if within_all:
                group.append(candidate)

        if len(group) < 2:
            continue

        for member in group:
            used_ids.add(int(_read_attr(member, "id")))

        ordered = _order_nearest_neighbor(group, buyer_lat, buyer_lng)

        bundled_km = 0.0
        curr_lat, curr_lng = buyer_lat, buyer_lng
        solo_trips_km = 0.0

        stops_payload: list[dict[str, Any]] = []
        total_kg = 0.0
        total_co2e_kg = 0.0
        total_cost_inr = 0.0
        earliest_expiry = float("inf")

        for stop in ordered:
            s_lat = float(_read_attr(stop, "latitude"))
            s_lng = float(_read_attr(stop, "longitude"))
            bundled_km += haversine_km(curr_lat, curr_lng, s_lat, s_lng)
            solo_trips_km += 2.0 * haversine_km(buyer_lat, buyer_lng, s_lat, s_lng)
            curr_lat, curr_lng = s_lat, s_lng

            qty = float(_read_attr(stop, "quantity_kg"))
            eff_price = float(_read_attr(stop, "effective_price_per_kg_inr"))
            hrs = float(_read_attr(stop, "hours_remaining"))

            total_kg += qty
            total_co2e_kg += float(_read_attr(stop, "estimated_co2e_kg"))
            total_cost_inr += qty * eff_price
            earliest_expiry = min(earliest_expiry, hrs)

            stops_payload.append(
                {
                    "id": int(_read_attr(stop, "id")),
                    "title": str(_read_attr(stop, "title")),
                    "supplier_name": str(_read_attr(stop, "supplier_name")),
                    "locality": str(_read_attr(stop, "locality")),
                    "material_type": str(_read_attr(stop, "material_type")),
                    "quantity_kg": round(qty, 2),
                    "latitude": s_lat,
                    "longitude": s_lng,
                    "effective_price_per_kg_inr": round(eff_price, 2),
                    "hours_remaining": round(hrs, 2),
                }
            )

        bundled_route_km = round(bundled_km, 1)
        solo_rounded_km = round(solo_trips_km, 1)
        if solo_rounded_km > 0:
            raw_saved = ((solo_rounded_km - bundled_route_km) / solo_rounded_km) * 100.0
            fuel_saved_pct = int(max(15, min(75, round(raw_saved))))
        else:
            fuel_saved_pct = 35

        clusters.append(
            {
                "cluster_id": f"cluster-{cluster_seq}",
                "cluster_name": _format_cluster_name(ordered),
                "stop_count": len(ordered),
                "listing_ids": [s["id"] for s in stops_payload],
                "stops": stops_payload,
                "total_kg": round(total_kg, 2),
                "total_co2e_kg": round(total_co2e_kg, 2),
                "total_cost_inr": round(total_cost_inr, 2),
                "bundled_route_km": bundled_route_km,
                "solo_trips_km": solo_rounded_km,
                "fuel_saved_pct": fuel_saved_pct,
                "earliest_expiry_hours": round(earliest_expiry, 2),
            }
        )
        cluster_seq += 1

    clusters.sort(key=lambda item: item["earliest_expiry_hours"])
    return clusters
