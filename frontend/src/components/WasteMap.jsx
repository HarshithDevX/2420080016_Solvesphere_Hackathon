import React, { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import { AlertTriangle, MapPin } from "lucide-react";
import { formatInr, MATERIAL_META } from "../constants/localities.js";
import ExpiryTimer from "./ExpiryTimer.jsx";

const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

function createBuyerIcon() {
  return L.divIcon({
    className: "eco-marker-wrapper",
    html: `<div style="width:16px;height:16px;border-radius:9999px;background:#1D4ED8;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(29,78,216,0.45);"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

function createListingIcon(listing, isSelected, clusterStopNumber) {
  const shortCode = MATERIAL_META[listing.material_type]?.shortCode || "W";
  const isCritical = listing.urgency_level === "critical";
  const isHigh = listing.urgency_level === "high";

  let bg = "#15803D";
  if (clusterStopNumber) {
    bg = "#166534";
  } else if (isCritical || listing.urgency_level === "expired") {
    bg = "#B91C1C";
  } else if (isHigh) {
    bg = "#B45309";
  }

  const size = isSelected || clusterStopNumber ? 34 : 28;
  const ring = clusterStopNumber
    ? "box-shadow: 0 0 0 4px rgba(21,128,61,0.28), 0 3px 10px rgba(24,24,27,0.25);"
    : isSelected
    ? "box-shadow: 0 0 0 4px rgba(21,128,61,0.28), 0 3px 10px rgba(24,24,27,0.25);"
    : "box-shadow: 0 2px 6px rgba(24,24,27,0.22);";
  const pulseClass = isCritical && !clusterStopNumber ? "eco-pin-critical" : "";
  const labelText = clusterStopNumber ? `${clusterStopNumber}` : shortCode;

  return L.divIcon({
    className: "eco-marker-wrapper",
    html: `<div class="${pulseClass}" style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:2px solid #ffffff;color:#ffffff;font-weight:700;font-size:${
      isSelected || clusterStopNumber ? 12 : 11
    }px;display:flex;align-items:center;justify-content:center;${ring}">${labelText}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2) - 4],
  });
}

function MapController({
  buyerLat,
  buyerLng,
  selectedListing,
  activeCluster,
  viewMode,
}) {
  const map = useMap();

  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [map, viewMode]);

  useEffect(() => {
    if (activeCluster && activeCluster.stops && activeCluster.stops.length > 0) {
      const points = [
        [buyerLat, buyerLng],
        ...activeCluster.stops.map((s) => [s.latitude, s.longitude]),
      ];
      map.fitBounds(points, { padding: [40, 40], maxZoom: 13 });
      return;
    }
    if (typeof buyerLat === "number" && typeof buyerLng === "number") {
      map.panTo([buyerLat, buyerLng], { animate: true });
    }
  }, [map, buyerLat, buyerLng, activeCluster]);

  useEffect(() => {
    if (
      !activeCluster &&
      selectedListing &&
      typeof selectedListing.latitude === "number" &&
      typeof selectedListing.longitude === "number"
    ) {
      map.flyTo([selectedListing.latitude, selectedListing.longitude], 13, {
        duration: 0.6,
      });
    }
  }, [map, selectedListing, activeCluster]);

  return null;
}

function WasteMap({
  listings,
  buyerLat,
  buyerLng,
  maxDistanceKm,
  selectedListing,
  activeCluster,
  onSelectListing,
  onRequestListing,
  viewMode,
  heightClass = "h-[580px]",
}) {
  const [tileErrorCount, setTileErrorCount] = useState(0);
  const buyerIcon = useMemo(() => createBuyerIcon(), []);

  const clusterStopOrderMap = useMemo(() => {
    const map = new Map();
    if (activeCluster && Array.isArray(activeCluster.stops)) {
      activeCluster.stops.forEach((stop, index) => {
        map.set(stop.id, index + 1);
      });
    }
    return map;
  }, [activeCluster]);

  const clusterRoutePositions = useMemo(() => {
    if (!activeCluster || !Array.isArray(activeCluster.stops)) {
      return [];
    }
    return [
      [buyerLat, buyerLng],
      ...activeCluster.stops.map((stop) => [stop.latitude, stop.longitude]),
    ];
  }, [activeCluster, buyerLat, buyerLng]);

  return (
    <div
      className={`${heightClass} w-full rounded-lg overflow-hidden border border-zinc-200 shadow-[0_1px_2px_rgba(0,0,0,0.04)] relative z-10 bg-[#F4F4F2]`}
    >
      <MapContainer
        center={[buyerLat, buyerLng]}
        zoom={12}
        scrollWheelZoom
        className="h-full w-full"
      >
        <TileLayer
          url={OSM_TILE_URL}
          attribution={OSM_ATTRIBUTION}
          eventHandlers={{
            tileerror: () => setTileErrorCount((c) => c + 1),
            tileload: () => setTileErrorCount(0),
          }}
        />

        <MapController
          buyerLat={buyerLat}
          buyerLng={buyerLng}
          selectedListing={selectedListing}
          activeCluster={activeCluster}
          viewMode={viewMode}
        />

        <Circle
          center={[buyerLat, buyerLng]}
          radius={Number(maxDistanceKm || 20) * 1000}
          pathOptions={{
            color: "#15803D",
            fillColor: "#15803D",
            fillOpacity: 0.06,
            weight: 1.5,
            dashArray: "6 6",
          }}
        />

        {clusterRoutePositions.length > 1 && (
          <>
            <Polyline
              positions={clusterRoutePositions}
              pathOptions={{
                color: "#15803D",
                weight: 7,
                opacity: 0.2,
              }}
            />
            <Polyline
              positions={clusterRoutePositions}
              pathOptions={{
                color: "#15803D",
                weight: 3,
                dashArray: "8 6",
                opacity: 0.95,
              }}
            />
          </>
        )}

        <Marker position={[buyerLat, buyerLng]} icon={buyerIcon}>
          <Tooltip direction="top" offset={[0, -10]}>
            Your pickup center
          </Tooltip>
        </Marker>

        {listings.map((item) => {
          const isSelected = selectedListing?.id === item.id;
          const stopNumber = clusterStopOrderMap.get(item.id) || null;
          const meta =
            MATERIAL_META[item.material_type] || MATERIAL_META.food_scraps;
          const icon = createListingIcon(item, isSelected, stopNumber);
          const effPrice = Number(
            item.effective_price_per_kg_inr ?? item.price_per_kg_inr ?? 0
          );

          return (
            <Marker
              key={item.id}
              position={[item.latitude, item.longitude]}
              icon={icon}
              eventHandlers={{
                click: () => {
                  if (onSelectListing) onSelectListing(item);
                },
              }}
            >
              <Popup>
                <div className="p-3.5 space-y-2.5 bg-white">
                  <div className="flex items-center justify-between gap-2 pr-4 text-[11px]">
                    <span className="font-medium text-zinc-600">
                      {stopNumber ? `Stop #${stopNumber} · ${meta.label}` : meta.label}
                    </span>
                    <span className="font-semibold text-[#15803D] tabular-nums">
                      {item.match_score}% match
                    </span>
                  </div>

                  <div>
                    <h4 className="text-sm font-semibold text-zinc-900 leading-snug">
                      {item.title}
                    </h4>
                    <div className="flex items-center gap-1 text-xs text-zinc-500 mt-0.5">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="tabular-nums">
                        {item.locality} · {item.distance_km.toFixed(1)} km
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 text-xs">
                    <ExpiryTimer expiresAt={item.expires_at} />
                    <span className="font-semibold text-zinc-900 tabular-nums">
                      {item.quantity_kg} kg ·{" "}
                      {effPrice <= 0 ? "Free" : `${formatInr(effPrice)}/kg`}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onRequestListing) onRequestListing(item);
                    }}
                    className="w-full min-h-[38px] rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium transition-colors"
                  >
                    Request pickup
                  </button>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      {tileErrorCount >= 4 && (
        <div className="absolute top-3 right-3 z-[450] max-w-xs bg-white/95 border border-zinc-200 rounded-lg px-3 py-2 shadow-sm text-[11px] text-zinc-700 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
          <span>
            Map tiles unavailable on this network. Pins and Haversine distances remain active.
          </span>
        </div>
      )}

      {/* Compact Legend */}
      <div className="absolute bottom-3 left-3 z-[450] bg-white/95 border border-zinc-200 rounded-lg px-3 py-1.5 text-[11px] text-zinc-600 flex flex-wrap items-center gap-3 shadow-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#15803D]" />
          Available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#B45309]" />
          &le;24h
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#B91C1C]" />
          &le;6h
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8]" />
          You
        </span>
      </div>
    </div>
  );
}

export default WasteMap;
