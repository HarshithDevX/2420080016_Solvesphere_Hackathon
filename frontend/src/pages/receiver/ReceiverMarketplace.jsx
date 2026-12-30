import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Crosshair, Map as MapIcon, RotateCcw, Route, Search, X } from "lucide-react";
import ListingRowCard from "../../components/ListingRowCard.jsx";
import RequestModal from "../../components/RequestModal.jsx";
import WasteMap from "../../components/WasteMap.jsx";
import { HYDERABAD_LOCALITIES } from "../../constants/localities.js";
import { fetchClusters, fetchListings } from "../../services/api.js";

const MATERIAL_TABS = [
  { id: "all", label: "All materials" },
  { id: "food_scraps", label: "Food Scraps" },
  { id: "sawdust", label: "Sawdust" },
  { id: "packaging", label: "Packaging" },
];

function ReceiverMarketplace({
  currentUser,
  prefs,
  lastSyncTick,
  onNotify,
  onOrderCreated,
}) {
  const [listings, setListings] = useState([]);
  const [clusters, setClusters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [materialFilter, setMaterialFilter] = useState("all");
  const [urgentOnly, setUrgentOnly] = useState(false);

  const [selectedLocality, setSelectedLocality] = useState(
    prefs.defaultLocality || "Kukatpally"
  );
  const [buyerCoords, setBuyerCoords] = useState(() => {
    const loc =
      HYDERABAD_LOCALITIES.find((l) => l.name === prefs.defaultLocality) ||
      HYDERABAD_LOCALITIES[0];
    return { lat: loc.lat, lng: loc.lng };
  });
  const [maxDistanceKm, setMaxDistanceKm] = useState(
    Number(prefs.defaultRadiusKm || 20)
  );
  const [sortBy, setSortBy] = useState("score");
  const [viewMode, setViewMode] = useState(prefs.defaultMapLayout || "split");
  const [mobileMapOpen, setMobileMapOpen] = useState(false);

  const [selectedListing, setSelectedListing] = useState(null);
  const [requestListing, setRequestListing] = useState(null);
  const [activeClusterRoute, setActiveClusterRoute] = useState(null);
  const [requestCluster, setRequestCluster] = useState(null);

  useEffect(() => {
    const loc = HYDERABAD_LOCALITIES.find(
      (l) => l.name === prefs.defaultLocality
    );
    if (loc) {
      setSelectedLocality(loc.name);
      setBuyerCoords({ lat: loc.lat, lng: loc.lng });
    }
  }, [prefs.defaultLocality]);

  useEffect(() => {
    setMaxDistanceKm(Number(prefs.defaultRadiusKm || 20));
  }, [prefs.defaultRadiusKm]);

  useEffect(() => {
    if (prefs.defaultMapLayout) {
      setViewMode(prefs.defaultMapLayout);
    }
  }, [prefs.defaultMapLayout]);

  const effectivePreferred =
    prefs.preferredMaterial || currentUser?.preferred_material || undefined;

  const loadData = useCallback(async () => {
    setError("");
    try {
      const [listData, clustersData] = await Promise.all([
        fetchListings({
          material: materialFilter !== "all" ? materialFilter : undefined,
          search: search.trim() || undefined,
          status: "available",
          buyer_lat: buyerCoords.lat,
          buyer_lng: buyerCoords.lng,
          max_distance_km: maxDistanceKm,
          preferred_material: effectivePreferred,
        }),
        fetchClusters({
          buyer_lat: buyerCoords.lat,
          buyer_lng: buyerCoords.lng,
          radius_km: 3.5,
        }).catch(() => []),
      ]);
      const nextClusters = Array.isArray(clustersData) ? clustersData : [];
      setListings(Array.isArray(listData) ? listData : []);
      setClusters(nextClusters);
      setActiveClusterRoute((prev) =>
        prev
          ? nextClusters.find((c) => c.cluster_id === prev.cluster_id) || null
          : null
      );
    } catch (err) {
      setError(err.message || "Could not load available materials.");
    } finally {
      setLoading(false);
    }
  }, [
    materialFilter,
    search,
    buyerCoords.lat,
    buyerCoords.lng,
    maxDistanceKm,
    effectivePreferred,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData, lastSyncTick]);

  const visibleListings = useMemo(() => {
    let items = [...listings];
    if (urgentOnly) {
      items = items.filter((item) => Number(item.hours_remaining) <= 24);
    }
    if (sortBy === "distance") {
      items.sort((a, b) => a.distance_km - b.distance_km);
    } else if (sortBy === "expiry") {
      items.sort((a, b) => a.hours_remaining - b.hours_remaining);
    } else if (sortBy === "price") {
      items.sort(
        (a, b) => a.effective_price_per_kg_inr - b.effective_price_per_kg_inr
      );
    } else if (sortBy === "quantity") {
      items.sort((a, b) => b.quantity_kg - a.quantity_kg);
    } else {
      items.sort((a, b) => b.match_score - a.match_score);
    }
    return items;
  }, [listings, urgentOnly, sortBy]);

  const stats = useMemo(() => {
    const expiringSoon = visibleListings.filter(
      (i) => Number(i.hours_remaining) <= 24
    ).length;
    const totalKg = visibleListings.reduce(
      (sum, i) => sum + Number(i.quantity_kg || 0),
      0
    );
    const totalCo2e = visibleListings.reduce(
      (sum, i) => sum + Number(i.estimated_co2e_kg || 0),
      0
    );
    return {
      count: visibleListings.length,
      expiringSoon,
      totalKg: Math.round(totalKg * 10) / 10,
      totalCo2e: Math.round(totalCo2e * 10) / 10,
    };
  }, [visibleListings]);

  const handleLocalityChange = (name) => {
    setSelectedLocality(name);
    const found = HYDERABAD_LOCALITIES.find((l) => l.name === name);
    if (found) setBuyerCoords({ lat: found.lat, lng: found.lng });
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      if (onNotify) onNotify("info", "GPS unavailable; choose a locality.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSelectedLocality("GPS");
        setBuyerCoords({
          lat: Number(pos.coords.latitude.toFixed(4)),
          lng: Number(pos.coords.longitude.toFixed(4)),
        });
      },
      () => {
        if (onNotify) onNotify("info", "Location permission denied.");
      },
      { timeout: 6000 }
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Inline Availability Summary */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            Available raw materials nearby
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Select a batch below to request pickup and lock price in escrow.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#52525B] tabular-nums">
          <span>
            <strong className="text-[#18181B]">{stats.count}</strong> available
          </span>
          <span>
            <strong className="text-[#B45309]">{stats.expiringSoon}</strong> expiring &lt;24h
          </span>
          <span>
            <strong className="text-[#18181B]">{stats.totalKg} kg</strong> stock
          </span>
          <span>
            <strong className="text-[#15803D]">{stats.totalCo2e} kg</strong> est. CO2e
          </span>
        </div>
      </div>

      {/* Filter Bar */}
      <section className="bg-white border border-[#E4E4E7] rounded-lg p-4 space-y-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search food scraps, sawdust, packaging, or locality..."
              className="w-full min-h-[42px] pl-9 pr-9 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#18181B]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {MATERIAL_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMaterialFilter(tab.id)}
                className={`min-h-[38px] px-3 rounded-lg border text-xs font-medium transition-colors ${
                  materialFilter === tab.id
                    ? "border-[#15803D] bg-[#ECFDF5] text-[#15803D]"
                    : "border-[#E4E4E7] bg-white text-[#52525B] hover:text-[#18181B]"
                }`}
              >
                {tab.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setUrgentOnly((p) => !p)}
              className={`min-h-[38px] px-3 rounded-lg border text-xs font-medium transition-colors ${
                urgentOnly
                  ? "border-[#B91C1C] bg-red-50 text-[#B91C1C]"
                  : "border-[#E4E4E7] bg-white text-[#52525B] hover:text-[#18181B]"
              }`}
            >
              Expiring &le;24h
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-zinc-100 items-end">
          <div>
            <label className="block text-[11px] font-medium text-[#71717A] mb-1">
              Your locality
            </label>
            <div className="flex gap-1.5">
              <select
                value={selectedLocality}
                onChange={(e) => handleLocalityChange(e.target.value)}
                className="flex-1 min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D]"
              >
                {selectedLocality === "GPS" && (
                  <option value="GPS">
                    GPS ({buyerCoords.lat}, {buyerCoords.lng})
                  </option>
                )}
                {HYDERABAD_LOCALITIES.map((loc) => (
                  <option key={loc.name} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleUseGps}
                className="min-h-[42px] px-3 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-xs font-medium text-[#18181B] inline-flex items-center gap-1"
              >
                <Crosshair className="w-3.5 h-3.5" />
                GPS
              </button>
            </div>
          </div>

          <div className="min-h-[42px] flex flex-col justify-center">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-medium text-[#71717A]">
                Distance radius
              </span>
              <span className="text-xs font-semibold text-[#18181B] tabular-nums">
                {maxDistanceKm} km
              </span>
            </div>
            <input
              type="range"
              min="2"
              max="25"
              step="1"
              value={maxDistanceKm}
              onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
              className="w-full eco-slider"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#71717A] mb-1">
              Sort order
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D]"
            >
              <option value="score">Best overall match</option>
              <option value="distance">Nearest first</option>
              <option value="expiry">Expiring soonest</option>
              <option value="price">Lowest price</option>
              <option value="quantity">Largest quantity</option>
            </select>
          </div>

          <div className="hidden lg:flex bg-[#F4F4F2] p-0.5 rounded-lg border border-[#E4E4E7]">
            {[
              { id: "split", label: "Split" },
              { id: "grid", label: "List" },
              { id: "map", label: "Map" },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`flex-1 min-h-[38px] rounded-md text-xs font-medium ${
                  viewMode === m.id
                    ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : "text-[#52525B]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Nearby Combined Pickups Suggestion (Milk-Run 3.5 km) */}
      {clusters.length > 0 && (
        <section className="bg-white border border-[#E4E4E7] rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Route className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-[#18181B]">
                Nearby combined pickup · {clusters[0].cluster_name}
              </div>
              <div className="text-xs text-[#52525B] tabular-nums mt-0.5">
                {clusters[0].stop_count} stops within 3.5 km · {clusters[0].total_kg} kg total ·{" "}
                {clusters[0].bundled_route_km} km route (saves ~{clusters[0].fuel_saved_pct}% travel vs. solo trips)
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveClusterRoute((prev) =>
                  prev?.cluster_id === clusters[0].cluster_id ? null : clusters[0]
                );
                setMobileMapOpen(true);
              }}
              className="min-h-[42px] px-3.5 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-xs font-medium text-[#18181B]"
            >
              {activeClusterRoute?.cluster_id === clusters[0].cluster_id
                ? "Hide route"
                : "Preview route"}
            </button>
            <button
              type="button"
              onClick={() => setRequestCluster(clusters[0])}
              className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium"
            >
              Claim combined pickup
            </button>
          </div>
        </section>
      )}

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-36 rounded-lg bg-white border border-[#E4E4E7] animate-pulse"
            />
          ))}
        </div>
      ) : visibleListings.length === 0 ? (
        <div className="bg-white border border-[#E4E4E7] rounded-lg p-8 text-center space-y-3">
          <p className="text-sm text-[#52525B]">
            No available surplus batches match these filters right now; widen distance or reset filters to see nearby offers.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setMaterialFilter("all");
              setUrgentOnly(false);
              setMaxDistanceKm(25);
            }}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-sm font-medium text-[#18181B]"
          >
            <RotateCcw className="w-4 h-4" />
            Reset filters
          </button>
        </div>
      ) : viewMode === "map" ? (
        <WasteMap
          listings={visibleListings}
          buyerLat={buyerCoords.lat}
          buyerLng={buyerCoords.lng}
          maxDistanceKm={maxDistanceKm}
          selectedListing={selectedListing}
          activeCluster={activeClusterRoute}
          onSelectListing={(item) => {
            setActiveClusterRoute(null);
            setSelectedListing(item);
          }}
          onRequestListing={setRequestListing}
          viewMode={viewMode}
          heightClass="h-[580px]"
        />
      ) : (
        <div className="space-y-4">
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobileMapOpen((prev) => !prev)}
              className="w-full min-h-[42px] px-4 rounded-lg bg-white border border-[#E4E4E7] text-xs font-medium text-[#18181B] flex items-center justify-between"
            >
              <span className="inline-flex items-center gap-2">
                <MapIcon className="w-4 h-4 text-[#15803D]" />
                {mobileMapOpen ? "Hide live map" : "Show live map"}
              </span>
              <span className="tabular-nums text-[#71717A]">
                {visibleListings.length} nearby
              </span>
            </button>
            {mobileMapOpen && (
              <div className="mt-3">
                <WasteMap
                  listings={visibleListings}
                  buyerLat={buyerCoords.lat}
                  buyerLng={buyerCoords.lng}
                  maxDistanceKm={maxDistanceKm}
                  selectedListing={selectedListing}
                  activeCluster={activeClusterRoute}
                  onSelectListing={(item) => {
                    setActiveClusterRoute(null);
                    setSelectedListing(item);
                  }}
                  onRequestListing={setRequestListing}
                  viewMode="mobile"
                  heightClass="h-[340px]"
                />
              </div>
            )}
          </div>

          <div
            className={
              viewMode === "grid"
                ? "grid grid-cols-1 md:grid-cols-2 gap-4"
                : "grid grid-cols-1 lg:grid-cols-[1.18fr_1fr] gap-5 items-start"
            }
          >
            <div
              className={
                viewMode === "grid"
                  ? "contents"
                  : "space-y-3.5 lg:max-h-[600px] lg:overflow-y-auto lg:pr-1"
              }
            >
              {visibleListings.map((item) => (
                <ListingRowCard
                  key={item.id}
                  listing={item}
                  isSelected={selectedListing?.id === item.id}
                  compact={Boolean(prefs.compactCards)}
                  highlightUrgent={Boolean(prefs.highlightUrgent)}
                  onSelect={(entry) => {
                    setActiveClusterRoute(null);
                    setSelectedListing(entry);
                  }}
                  onRequest={setRequestListing}
                />
              ))}
            </div>

            {viewMode === "split" && (
              <div className="hidden lg:block lg:sticky lg:top-20">
                <WasteMap
                  listings={visibleListings}
                  buyerLat={buyerCoords.lat}
                  buyerLng={buyerCoords.lng}
                  maxDistanceKm={maxDistanceKm}
                  selectedListing={selectedListing}
                  activeCluster={activeClusterRoute}
                  onSelectListing={(item) => {
                    setActiveClusterRoute(null);
                    setSelectedListing(item);
                  }}
                  onRequestListing={setRequestListing}
                  viewMode={viewMode}
                  heightClass="h-[580px]"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {(requestListing || requestCluster) && (
        <RequestModal
          listing={requestListing}
          cluster={requestCluster}
          currentUser={currentUser}
          defaultLocality={selectedLocality}
          onClose={() => {
            setRequestListing(null);
            setRequestCluster(null);
          }}
          onSuccess={() => {
            loadData();
            if (onOrderCreated) onOrderCreated();
          }}
        />
      )}
    </div>
  );
}

export default ReceiverMarketplace;
