import React, { useMemo, useState } from "react";
import { CheckCircle2, Loader2, Lock, X } from "lucide-react";
import {
  formatInr,
  HYDERABAD_LOCALITIES,
  MATERIAL_META,
} from "../constants/localities.js";
import { claimCluster, createRequest } from "../services/api.js";
import ExpiryTimer from "./ExpiryTimer.jsx";

function RequestModal({
  listing,
  cluster,
  currentUser,
  defaultLocality,
  onClose,
  onSuccess,
}) {
  const isClusterMode = Boolean(cluster && !listing);
  const initialLocality =
    defaultLocality &&
    HYDERABAD_LOCALITIES.some((l) => l.name === defaultLocality)
      ? defaultLocality
      : currentUser?.locality || HYDERABAD_LOCALITIES[0].name;

  const [buyerName, setBuyerName] = useState(currentUser?.name || "");
  const [buyerLocality, setBuyerLocality] = useState(initialLocality);
  const [requestedQty, setRequestedQty] = useState(
    listing ? String(listing.quantity_kg) : "0"
  );
  const [paymentMethod, setPaymentMethod] = useState("upi_demo");
  const [message, setMessage] = useState(
    isClusterMode
      ? `Combined pickup request for ${cluster.cluster_name}`
      : "Ready for collection with clean containers upon confirmation."
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [resultInfo, setResultInfo] = useState(null);

  const meta = listing
    ? MATERIAL_META[listing.material_type] || MATERIAL_META.food_scraps
    : null;
  const basePrice = listing
    ? Number(listing.base_price_per_kg_inr ?? listing.price_per_kg_inr ?? 0)
    : 0;
  const effectivePrice = listing
    ? Number(listing.effective_price_per_kg_inr ?? listing.price_per_kg_inr ?? 0)
    : 0;
  const discountPct = listing ? Number(listing.discount_percent ?? 0) : 0;

  const qtyNum = Number(requestedQty);
  const totalAmount = useMemo(() => {
    if (isClusterMode) return Number(cluster?.total_cost_inr || 0);
    if (effectivePrice <= 0 || !Number.isFinite(qtyNum) || qtyNum <= 0) return 0;
    return Number((qtyNum * effectivePrice).toFixed(2));
  }, [isClusterMode, cluster?.total_cost_inr, effectivePrice, qtyNum]);

  const savedAmount = useMemo(() => {
    if (isClusterMode || discountPct <= 0 || !Number.isFinite(qtyNum) || qtyNum <= 0) {
      return 0;
    }
    return Math.max(0, Number(((basePrice - effectivePrice) * qtyNum).toFixed(2)));
  }, [isClusterMode, discountPct, qtyNum, basePrice, effectivePrice]);

  const isPaid = totalAmount > 0;
  const walletBalance = Number(currentUser?.wallet_balance_inr ?? 0);
  const insufficientWallet =
    isPaid && paymentMethod === "wallet" && walletBalance < totalAmount;

  if (!listing && !cluster) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!buyerName.trim()) {
      setError("Enter receiver name.");
      return;
    }

    if (!isClusterMode) {
      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        setError("Quantity must be greater than 0 kg.");
        return;
      }
      if (qtyNum > listing.quantity_kg) {
        setError(`Maximum available quantity is ${listing.quantity_kg} kg.`);
        return;
      }
    }

    if (insufficientWallet) {
      setError(
        `Insufficient EcoWallet balance (${formatInr(walletBalance, 2)} available). Choose UPI Instant Escrow instead.`
      );
      return;
    }

    setSubmitting(true);
    try {
      if (isClusterMode) {
        const res = await claimCluster({
          listing_ids: cluster.listing_ids,
          buyer_name: buyerName.trim(),
          buyer_locality: buyerLocality,
          payment_method: isPaid ? paymentMethod : "free",
          message: message.trim(),
        });
        setResultInfo({
          headline: `${res.claimed_count} pickups requested`,
          subtext:
            res.total_amount_inr > 0
              ? `${formatInr(res.total_amount_inr, 2)} held in escrow across ${res.claimed_count} stops.`
              : `All ${res.claimed_count} free stops requested cleanly.`,
        });
        if (onSuccess) onSuccess(res);
      } else {
        const order = await createRequest({
          listing_id: listing.id,
          buyer_name: buyerName.trim(),
          buyer_locality: buyerLocality,
          requested_qty_kg: qtyNum,
          message: message.trim(),
          payment_method: isPaid ? paymentMethod : "free",
        });
        setResultInfo({
          headline: "Pickup requested",
          subtext: `Request #${order.id} for ${order.requested_qty_kg} kg sent to ${order.supplier_name}.${
            order.total_amount_inr > 0
              ? ` ${formatInr(order.total_amount_inr, 2)} is held in escrow until 4-digit OTP handover.`
              : ""
          }`,
        });
        if (onSuccess) onSuccess(order);
      }
    } catch (err) {
      setError(err.message || "Could not submit pickup request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 no-print">
      <div className="bg-white w-full max-w-lg rounded-xl border border-zinc-200 shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              {isClusterMode
                ? `Claim combined pickup · ${cluster.stop_count} stops`
                : "Request material pickup"}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
              {isClusterMode
                ? `${cluster.cluster_name} · ${cluster.total_kg} kg total`
                : `${meta.label} · ${listing.locality} (${listing.distance_km.toFixed(1)} km away)`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close request modal"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[82vh] overflow-y-auto space-y-4">
          {resultInfo ? (
            <div className="py-5 text-center space-y-4">
              <div className="w-11 h-11 rounded-lg bg-[#ECFDF5] text-[#15803D] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-zinc-900">
                  {resultInfo.headline}
                </h3>
                <p className="text-sm text-zinc-600">{resultInfo.subtext}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {isClusterMode ? (
                <div className="border border-zinc-200 rounded-lg divide-y divide-zinc-200 text-xs">
                  {cluster.stops.map((stop, idx) => (
                    <div
                      key={stop.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-zinc-900">
                          {idx + 1}. {stop.title}
                        </span>
                        <div className="text-zinc-500">
                          {stop.supplier_name} · {stop.locality}
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="font-medium text-zinc-900">
                          {stop.quantity_kg} kg
                        </div>
                        <div className="text-zinc-500">
                          {stop.effective_price_per_kg_inr > 0
                            ? `${formatInr(stop.effective_price_per_kg_inr)}/kg`
                            : "Free"}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3.5 rounded-lg bg-[#F8F8F6] border border-zinc-200 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-zinc-900">
                        {listing.title}
                      </div>
                      <div className="text-zinc-600 mt-0.5">
                        {listing.supplier_name} · {listing.quantity_kg} kg available
                      </div>
                    </div>
                    <ExpiryTimer expiresAt={listing.expires_at} />
                  </div>
                  {listing.condition_notes && (
                    <p className="text-zinc-600 pt-1 border-t border-zinc-200/70">
                      {listing.condition_notes}
                    </p>
                  )}
                </div>
              )}

              {savedAmount > 0 && (
                <div className="px-3.5 py-2.5 rounded-lg bg-[#ECFDF5] border border-[#DCFCE7] text-xs text-[#15803D] font-medium tabular-nums">
                  Spoilage Auto-Drop ({discountPct}% off) saves {formatInr(savedAmount, 2)} on this order.
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C]">
                  {error}
                </div>
              )}

              {!isClusterMode && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-zinc-700">
                        Quantity (kg)
                      </label>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRequestedQty(String(listing.quantity_kg))}
                          className="text-[11px] font-medium text-[#15803D] hover:underline"
                        >
                          100%
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRequestedQty(
                              String(Math.max(1, Number((listing.quantity_kg / 2).toFixed(1))))
                            )
                          }
                          className="text-[11px] font-medium text-zinc-600 hover:underline"
                        >
                          50%
                        </button>
                      </div>
                    </div>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max={listing.quantity_kg}
                      required
                      value={requestedQty}
                      onChange={(e) => setRequestedQty(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm tabular-nums focus:outline-none focus:border-emerald-700"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      Drop locality
                    </label>
                    <select
                      value={buyerLocality}
                      onChange={(e) => setBuyerLocality(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm focus:outline-none focus:border-emerald-700"
                    >
                      {HYDERABAD_LOCALITIES.map((loc) => (
                        <option key={loc.name} value={loc.name}>
                          {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Receiver name
                  </label>
                  <input
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm focus:outline-none focus:border-emerald-700"
                  />
                </div>
                {isClusterMode && (
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      Drop locality
                    </label>
                    <select
                      value={buyerLocality}
                      onChange={(e) => setBuyerLocality(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm focus:outline-none focus:border-emerald-700"
                    >
                      {HYDERABAD_LOCALITIES.map((loc) => (
                        <option key={loc.name} value={loc.name}>
                          {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Payment & Escrow Block */}
              <div className="p-3.5 rounded-lg border border-zinc-200 bg-[#F8F8F6] space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-600">Total payable</span>
                  <span className="text-base font-semibold text-zinc-900 tabular-nums">
                    {isPaid ? formatInr(totalAmount, 2) : "Free (₹0.00)"}
                  </span>
                </div>

                {isPaid ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod("upi_demo")}
                        className={`min-h-[42px] px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                          paymentMethod === "upi_demo"
                            ? "border-[#1D4ED8] bg-white ring-1 ring-[#1D4ED8]"
                            : "border-zinc-200 bg-white"
                        }`}
                      >
                        <div className="font-medium text-zinc-900">
                          UPI Instant (Demo Escrow)
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          greengrow@okaxis
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod("wallet")}
                        className={`min-h-[42px] px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                          paymentMethod === "wallet"
                            ? "border-emerald-700 bg-white ring-1 ring-emerald-700"
                            : "border-zinc-200 bg-white"
                        }`}
                      >
                        <div className="font-medium text-zinc-900">
                          EcoWallet Balance
                        </div>
                        <div className="text-[11px] text-zinc-500 tabular-nums">
                          Available: {formatInr(walletBalance, 2)}
                        </div>
                      </button>
                    </div>

                    <div className="flex items-start gap-2 text-[11px] text-zinc-600">
                      <Lock className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0 mt-0.5" />
                      <span>
                        Funds are held safely in EcoConnect escrow and released to the supplier only after 4-digit OTP handover verification.
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-[#15803D]">
                    Free circular pickup — ₹0.00 charged.
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Collection note
                </label>
                <input
                  type="text"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-4 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-sm font-medium text-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || insufficientWallet}
                  className="min-h-[42px] px-5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {isClusterMode
                    ? `Claim ${cluster.stop_count} stops`
                    : isPaid
                    ? `Hold ${formatInr(totalAmount, 2)} & Request`
                    : "Confirm pickup request"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default RequestModal;
