import React from "react";
import { cleanPersonName, MATERIAL_META } from "../constants/localities.js";
import ExpiryTimer from "./ExpiryTimer.jsx";

function getPlainPricingNote(listing, basePrice, effPrice, discountPct) {
  if (listing.pricing_mode !== "paid" || basePrice <= 0) {
    return "Free pickup";
  }
  if (discountPct === 100 || effPrice <= 0) {
    return `Free today (was ₹${basePrice}/kg near expiry)`;
  }
  if (discountPct > 0) {
    return `₹${effPrice}/kg now (${discountPct}% off from ₹${basePrice}, drops to Free at 2h left)`;
  }
  return `₹${effPrice}/kg · auto-discounts closer to expiry`;
}

function ListingRowCard({
  listing,
  isSelected,
  compact = false,
  highlightUrgent = true,
  onSelect,
  onRequest,
}) {
  const meta =
    MATERIAL_META[listing.material_type] || MATERIAL_META.food_scraps;
  const basePrice = Number(
    listing.base_price_per_kg_inr ?? listing.price_per_kg_inr ?? 0
  );
  const effPrice = Number(
    listing.effective_price_per_kg_inr ?? listing.price_per_kg_inr ?? 0
  );
  const discountPct = Number(listing.discount_percent ?? 0);
  const isCritical = Number(listing.hours_remaining || 0) <= 6;

  // Maximum one meaningful status indicator per card
  let statusText = "Available";
  let statusCls = "text-[#15803D]";
  if (discountPct === 100) {
    statusText = "Free near expiry";
    statusCls = "text-[#B91C1C] font-medium";
  } else if (discountPct > 0) {
    statusText = `-${discountPct}% auto-drop`;
    statusCls = "text-[#B45309] font-medium";
  } else if (isCritical && highlightUrgent) {
    statusText = "Expiring soon";
    statusCls = "text-[#B91C1C] font-medium";
  }

  return (
    <article
      onClick={() => onSelect && onSelect(listing)}
      className={`cursor-pointer bg-white rounded-lg border transition-colors ${
        compact ? "p-3.5 space-y-2" : "p-4 sm:p-5 space-y-2.5"
      } ${
        isSelected
          ? "border-[#15803D] ring-1 ring-[#15803D]"
          : "border-[#E4E4E7] hover:border-zinc-300"
      } ${
        highlightUrgent && isCritical ? "border-l-2 border-l-[#B91C1C]" : ""
      }`}
    >
      {/* Title & Price */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-[#71717A] mb-0.5">{meta.label}</div>
          <h3 className="text-[15px] font-semibold text-[#18181B] leading-snug">
            {listing.title}
          </h3>
        </div>

        <div className="text-right shrink-0 tabular-nums">
          {effPrice <= 0 ? (
            <div className="flex items-baseline gap-1.5">
              {discountPct === 100 && basePrice > 0 && (
                <span className="text-xs text-zinc-400 line-through">
                  ₹{basePrice}
                </span>
              )}
              <span className="text-sm font-semibold text-[#15803D]">Free</span>
            </div>
          ) : (
            <div className="flex items-baseline gap-1.5">
              {discountPct > 0 && (
                <span className="text-xs text-zinc-400 line-through">
                  ₹{basePrice}
                </span>
              )}
              <span className="text-sm font-semibold text-[#18181B]">
                ₹{effPrice}/kg
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Inline Metadata + One Meaningful Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-[#52525B] tabular-nums">
          {cleanPersonName(listing.supplier_name)} · {listing.locality} ·{" "}
          {listing.distance_km.toFixed(1)} km · ★{" "}
          {Number(listing.supplier_trust_rating || 4.8).toFixed(1)}
        </div>
        <span className={`text-xs ${statusCls}`}>{statusText}</span>
      </div>

      {/* Condition / Availability + Plain Pricing Note */}
      <p className="text-xs text-[#52525B] leading-relaxed">
        {listing.condition_notes || "Ready for local pickup."}
      </p>

      {listing.pricing_mode === "paid" && basePrice > 0 && (
        <div className="text-[11px] text-[#71717A] tabular-nums">
          {getPlainPricingNote(listing, basePrice, effPrice, discountPct)}
        </div>
      )}

      {/* Non-Clipping Action Footer */}
      <div className="border-t border-zinc-100 pt-3 flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums min-w-0">
          <span className="font-semibold text-[#18181B] whitespace-nowrap">
            {listing.quantity_kg} kg
          </span>
          <span className="text-zinc-300">·</span>
          <span className="text-[#71717A] whitespace-nowrap">
            ~{listing.estimated_co2e_kg} kg est. CO2e
          </span>
          <span className="text-zinc-300">·</span>
          <ExpiryTimer
            expiresAt={listing.expires_at}
            highlightUrgent={highlightUrgent}
          />
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (onRequest) onRequest(listing);
          }}
          className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
        >
          Request pickup
        </button>
      </div>
    </article>
  );
}

export default ListingRowCard;
