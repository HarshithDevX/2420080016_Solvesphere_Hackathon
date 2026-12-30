import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, FileText, Star } from "lucide-react";
import {
  cleanPersonName,
  formatInr,
  formatRelativeTime,
  MATERIAL_META,
} from "../../constants/localities.js";
import { fetchRequests, rateRequest } from "../../services/api.js";

const FILTER_TABS = [
  { id: "all", label: "All requests" },
  { id: "active", label: "Active & OTP" },
  { id: "completed", label: "Completed" },
  { id: "rejected", label: "Declined" },
];

const FOUR_STAGES = ["Requested", "Accepted", "In transit", "Completed"];

function getStageIndex(req) {
  if (req.status === "completed") return 3;
  if (
    ["in_transit", "arrived_at_receiver", "otp_verified"].includes(
      req.delivery_stage
    )
  ) {
    return 2;
  }
  if (req.status === "accepted") return 1;
  return 0;
}

function ReceiverPickups({
  lastSyncTick,
  onNotify,
  onOpenReceipt,
  onBrowseMarketplace,
}) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  const [ratingTargetId, setRatingTargetId] = useState(null);
  const [ratingValue, setRatingValue] = useState(5);
  const [ratingFeedback, setRatingFeedback] = useState("");
  const [submittingRating, setSubmittingRating] = useState(false);

  const loadOrders = useCallback(async () => {
    try {
      const data = await fetchRequests();
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load pickups.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders, lastSyncTick]);

  const visibleOrders = useMemo(() => {
    if (filter === "active") {
      return orders.filter((o) => ["pending", "accepted"].includes(o.status));
    }
    if (filter === "completed") {
      return orders.filter((o) => o.status === "completed");
    }
    if (filter === "rejected") {
      return orders.filter((o) => o.status === "rejected");
    }
    return orders;
  }, [orders, filter]);

  const handleCopyOtp = async (otp) => {
    try {
      await navigator.clipboard.writeText(otp);
      if (onNotify) onNotify("info", `Copied Pickup OTP ${otp}`, undefined, true);
    } catch {
      if (onNotify) onNotify("info", `Pickup OTP: ${otp}`, undefined, true);
    }
  };

  const handleSubmitRating = async (orderId) => {
    setSubmittingRating(true);
    try {
      await rateRequest(orderId, ratingValue, ratingFeedback);
      setRatingTargetId(null);
      setRatingFeedback("");
      loadOrders();
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Rating failed.");
    } finally {
      setSubmittingRating(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            My pickup requests
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Track order approvals, share your 4-digit OTP at handover, and view receipts.
          </p>
        </div>

        <div className="flex items-center gap-1 bg-[#F4F4F2] p-0.5 rounded-lg border border-[#E4E4E7] overflow-x-auto">
          {FILTER_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`min-h-[36px] px-3 rounded-md text-xs font-medium whitespace-nowrap ${
                filter === t.id
                  ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                  : "text-[#52525B]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-40 rounded-lg bg-white border border-[#E4E4E7] animate-pulse" />
      ) : visibleOrders.length === 0 ? (
        <div className="bg-white border border-[#E4E4E7] rounded-lg p-8 text-center space-y-3">
          <p className="text-sm text-[#52525B]">
            You have no pickup requests in this view yet; browse Marketplace to request nearby surplus.
          </p>
          <button
            type="button"
            onClick={onBrowseMarketplace}
            className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium"
          >
            Browse marketplace
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleOrders.map((order) => {
            const meta =
              MATERIAL_META[order.material_type] || MATERIAL_META.food_scraps;
            const stageIdx = getStageIndex(order);
            const isRejected = order.status === "rejected";

            return (
              <article
                key={order.id}
                className="bg-white border border-[#E4E4E7] rounded-lg p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-[#71717A]">{meta.label}</div>
                    <h2 className="text-[15px] font-semibold text-[#18181B]">
                      {order.listing_title}
                    </h2>
                    <div className="text-xs text-[#52525B] tabular-nums mt-0.5">
                      {cleanPersonName(order.supplier_name)} · {order.listing_locality} ·{" "}
                      {order.requested_qty_kg} kg ·{" "}
                      {order.total_amount_inr > 0
                        ? `${formatInr(order.total_amount_inr, 2)} (${order.payment_status.replace(/_/g, " ")})`
                        : "Free pickup"}{" "}
                      · {formatRelativeTime(order.created_at)}
                    </div>
                  </div>

                  {/* Bold Copyable Pickup OTP when Accepted */}
                  {order.status === "accepted" && order.pickup_otp ? (
                    <button
                      type="button"
                      onClick={() => handleCopyOtp(order.pickup_otp)}
                      className="min-h-[40px] inline-flex items-center gap-2 px-3.5 rounded-lg bg-[#ECFDF5] border border-[#DCFCE7] text-[#15803D] text-xs font-semibold tabular-nums shrink-0"
                    >
                      <span>Pickup OTP: {order.pickup_otp}</span>
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span
                      className={`text-xs font-medium capitalize ${
                        isRejected
                          ? "text-[#B91C1C]"
                          : order.status === "completed"
                          ? "text-[#15803D]"
                          : "text-[#B45309]"
                      }`}
                    >
                      {order.status === "rejected"
                        ? "Declined · refunded"
                        : order.delivery_stage.replace(/_/g, " ")}
                    </span>
                  )}
                </div>

                {/* Operational Progression */}
                {!isRejected && (
                  <div className="grid grid-cols-4 gap-1.5">
                    {FOUR_STAGES.map((label, idx) => (
                      <div key={label} className="space-y-1">
                        <div
                          className={`h-1.5 rounded-full ${
                            idx <= stageIdx ? "bg-[#15803D]" : "bg-zinc-200"
                          }`}
                        />
                        <div
                          className={`text-[11px] ${
                            idx <= stageIdx
                              ? "text-[#18181B] font-medium"
                              : "text-[#71717A]"
                          }`}
                        >
                          {label}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {order.assigned_agent_name && order.status === "accepted" && (
                  <div className="text-xs text-[#52525B]">
                    EV agent: <strong className="text-[#18181B]">{order.assigned_agent_name}</strong> — share OTP {order.pickup_otp} when your batch arrives.
                  </div>
                )}

                {order.status === "completed" && (
                  <div className="pt-2 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {!order.quality_rating ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRatingTargetId((prev) =>
                              prev === order.id ? null : order.id
                            )
                          }
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-[#18181B] font-medium"
                        >
                          <Star className="w-3.5 h-3.5 text-[#B45309]" />
                          Rate quality (1–5★)
                        </button>
                      ) : (
                        <span className="text-[#52525B] tabular-nums">
                          Rated {order.quality_rating}/5★
                          {order.quality_feedback ? ` — “${order.quality_feedback}”` : ""}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenReceipt(order)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-[#18181B] font-medium"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      View receipt
                    </button>
                  </div>
                )}

                {ratingTargetId === order.id && (
                  <div className="p-3 rounded-lg bg-[#F8F8F6] border border-[#E4E4E7] flex flex-wrap items-center gap-2">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setRatingValue(n)}
                          className={`px-2 py-1 rounded text-xs font-medium ${
                            n <= ratingValue
                              ? "bg-[#B45309] text-white"
                              : "bg-white border border-zinc-300 text-zinc-700"
                          }`}
                        >
                          {n}★
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={ratingFeedback}
                      onChange={(e) => setRatingFeedback(e.target.value)}
                      placeholder="Optional quality comment"
                      className="flex-1 min-w-[160px] min-h-[38px] px-3 rounded-lg border border-zinc-300 bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={submittingRating}
                      onClick={() => handleSubmitRating(order.id)}
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium"
                    >
                      Save rating
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ReceiverPickups;
