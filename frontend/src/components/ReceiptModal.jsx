import React from "react";
import { Printer, X } from "lucide-react";
import { formatInr, MATERIAL_META, parseUtcDate } from "../constants/localities.js";

function ReceiptModal({ requestItem, onClose }) {
  if (!requestItem) return null;

  const meta =
    MATERIAL_META[requestItem.material_type] || MATERIAL_META.food_scraps;
  const gross = Number(requestItem.total_amount_inr || 0);
  const fee = Number(requestItem.platform_fee_inr || 0);
  const netPayout = Math.max(0, Number((gross - fee).toFixed(2)));
  const isPaid = gross > 0;
  const formattedTime = parseUtcDate(requestItem.created_at).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-xl rounded-xl border border-zinc-200 shadow-xl overflow-hidden eco-print-receipt">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              Diversion &amp; Settlement Receipt
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
              ECO-CERT-{String(requestItem.id).padStart(4, "0")} · {formattedTime}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="no-print w-8 h-8 rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-zinc-200 text-xs">
            <span className="font-medium text-[#15803D]">
              {requestItem.pickup_otp
                ? `Handover verified (OTP ${requestItem.pickup_otp})`
                : "Handover verified"}
            </span>
            <span className="text-zinc-600 tabular-nums">
              {meta.label} · {requestItem.requested_qty_kg} kg
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-[#F8F8F6] border border-zinc-200 space-y-1">
              <div className="text-zinc-500 font-medium">Supplier</div>
              <div className="text-sm font-semibold text-zinc-900">
                {requestItem.supplier_name}
              </div>
              <div className="text-zinc-600">{requestItem.listing_locality}</div>
            </div>

            <div className="p-3.5 rounded-lg bg-[#F8F8F6] border border-zinc-200 space-y-1">
              <div className="text-zinc-500 font-medium">Receiver</div>
              <div className="text-sm font-semibold text-zinc-900">
                {requestItem.buyer_name}
              </div>
              <div className="text-zinc-600">{requestItem.buyer_locality}</div>
            </div>
          </div>

          <div className="border border-zinc-200 rounded-lg divide-y divide-zinc-200 text-xs">
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-zinc-500">Material batch</span>
              <span className="font-medium text-zinc-900 text-right">
                {requestItem.listing_title}
              </span>
            </div>
            {requestItem.assigned_agent_name && (
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <span className="text-zinc-500">Delivery partner</span>
                <span className="font-medium text-zinc-900">
                  {requestItem.assigned_agent_name}
                </span>
              </div>
            )}
            <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-[#ECFDF5]">
              <span className="text-[#15803D] font-medium">
                Est. carbon saved (demo estimate)
              </span>
              <span className="font-semibold text-[#15803D] tabular-nums">
                {requestItem.estimated_co2e_kg} kg CO2e ({requestItem.requested_qty_kg} × {meta.factor})
              </span>
            </div>
          </div>

          <div className="border border-zinc-200 rounded-lg p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
              <span className="font-semibold text-zinc-900">Payment summary</span>
              <span className="text-zinc-600 uppercase font-medium">
                {requestItem.payment_status === "released"
                  ? "Escrow released"
                  : isPaid
                  ? requestItem.payment_status.replace(/_/g, " ")
                  : "Free"}
              </span>
            </div>

            {isPaid ? (
              <>
                <div className="flex justify-between text-zinc-600">
                  <span>Gross amount ({requestItem.payment_method})</span>
                  <span className="font-medium text-zinc-900 tabular-nums">
                    {formatInr(gross, 2)}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>Platform fee (5%)</span>
                  <span className="font-medium text-zinc-900 tabular-nums">
                    -{formatInr(fee, 2)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-zinc-100 text-sm font-semibold text-zinc-900">
                  <span>Net supplier payout</span>
                  <span className="text-[#15803D] tabular-nums">
                    {formatInr(netPayout, 2)}
                  </span>
                </div>
              </>
            ) : (
              <div className="text-zinc-600">
                Zero-cost circular donation — ₹0.00 charged.
              </div>
            )}
          </div>

          {requestItem.quality_rating && (
            <div className="p-3 rounded-lg bg-[#F8F8F6] border border-zinc-200 text-xs flex items-center justify-between gap-2">
              <span className="text-zinc-600">Receiver rating</span>
              <span className="font-medium text-zinc-900 tabular-nums">
                {requestItem.quality_rating}/5★
                {requestItem.quality_feedback
                  ? ` — “${requestItem.quality_feedback}”`
                  : ""}
              </span>
            </div>
          )}

          <p className="text-[11px] text-zinc-500 text-center">
            SolveSphere 2026 EcoConnect prototype · Carbon figures use demo emission factors, not certified audits.
          </p>

          <div className="no-print flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-sm font-medium text-zinc-800"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium"
            >
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ReceiptModal;
