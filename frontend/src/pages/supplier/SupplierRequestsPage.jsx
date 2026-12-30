import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileText } from "lucide-react";
import {
  cleanPersonName,
  formatInr,
  formatRelativeTime,
} from "../../constants/localities.js";
import { fetchRequests, updateRequestStatus } from "../../services/api.js";

const REQ_TABS = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "accepted", label: "Accepted" },
  { id: "completed", label: "Completed" },
  { id: "rejected", label: "Rejected" },
];

function SupplierRequestsPage({
  lastSyncTick,
  onNotify,
  onOpenReceipt,
  onMutated,
}) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("all");
  const [busyReqId, setBusyReqId] = useState(null);
  const [otpInputs, setOtpInputs] = useState({});
  const [otpErrors, setOtpErrors] = useState({});

  const loadRequests = useCallback(async () => {
    try {
      const data = await fetchRequests();
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load requests.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests, lastSyncTick]);

  const visible = useMemo(() => {
    if (tab === "all") return requests;
    return requests.filter((r) => r.status === tab);
  }, [requests, tab]);

  const handleAction = async (reqId, nextStatus) => {
    setOtpErrors((prev) => ({ ...prev, [reqId]: "" }));

    if (nextStatus === "completed") {
      const code = (otpInputs[reqId] || "").trim();
      if (!/^\d{4}$/.test(code)) {
        setOtpErrors((prev) => ({
          ...prev,
          [reqId]: "Enter the 4-digit OTP shown by the receiver.",
        }));
        return;
      }
      setBusyReqId(`${reqId}-completed`);
      try {
        await updateRequestStatus(reqId, "completed", { otp: code });
        setOtpInputs((prev) => ({ ...prev, [reqId]: "" }));
        loadRequests();
        if (onMutated) onMutated();
      } catch (err) {
        setOtpErrors((prev) => ({
          ...prev,
          [reqId]: err.message || "Invalid 4-digit Pickup OTP",
        }));
      } finally {
        setBusyReqId(null);
      }
      return;
    }

    setBusyReqId(`${reqId}-${nextStatus}`);
    try {
      await updateRequestStatus(reqId, nextStatus);
      loadRequests();
      if (onMutated) onMutated();
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not update request.");
    } finally {
      setBusyReqId(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            Incoming pickup requests
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Accept requests to generate a 4-digit pickup OTP, or confirm material handover.
          </p>
        </div>

        <div className="flex items-center gap-1 bg-[#F4F4F2] p-0.5 rounded-lg border border-[#E4E4E7] overflow-x-auto">
          {REQ_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[36px] px-3 rounded-md text-xs font-medium whitespace-nowrap ${
                tab === t.id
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
        <div className="h-36 rounded-lg bg-white border border-[#E4E4E7] animate-pulse" />
      ) : visible.length === 0 ? (
        <div className="bg-white border border-[#E4E4E7] rounded-lg p-8 text-center">
          <p className="text-sm text-[#52525B]">
            No pickup requests in this status yet; incoming receiver requests appear here live.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          {visible.map((req) => (
            <div key={req.id} className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-[#18181B]">
                    {req.listing_title}
                  </div>
                  <div className="text-xs text-[#52525B] tabular-nums mt-0.5">
                    {cleanPersonName(req.buyer_name)} ({req.buyer_locality}) ·{" "}
                    {req.requested_qty_kg} kg ·{" "}
                    {req.total_amount_inr > 0
                      ? `${formatInr(req.total_amount_inr, 2)} (${req.payment_status.replace(/_/g, " ")})`
                      : "Free donation"}{" "}
                    · {formatRelativeTime(req.created_at)}
                  </div>
                  {req.message && (
                    <div className="text-xs text-[#71717A] mt-1">
                      “{req.message}”
                    </div>
                  )}
                </div>

                <span
                  className={`text-xs font-medium uppercase ${
                    req.status === "accepted"
                      ? "text-[#15803D]"
                      : req.status === "rejected"
                      ? "text-[#B91C1C]"
                      : req.status === "completed"
                      ? "text-[#15803D]"
                      : "text-[#B45309]"
                  }`}
                >
                  {req.status}
                </span>
              </div>

              {req.status === "pending" && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyReqId !== null}
                    onClick={() => handleAction(req.id, "accepted")}
                    className="min-h-[40px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium"
                  >
                    Accept &amp; generate OTP
                  </button>
                  <button
                    type="button"
                    disabled={busyReqId !== null}
                    onClick={() => handleAction(req.id, "rejected")}
                    className="min-h-[40px] px-4 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-[#18181B] text-xs font-medium"
                  >
                    Reject
                  </button>
                </div>
              )}

              {req.status === "accepted" && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-xs text-[#52525B]">
                    OTP generated and sent to receiver. Enter the receiver’s 4-digit OTP at dock handover to release payout:
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      placeholder="4-digit receiver OTP"
                      value={otpInputs[req.id] || ""}
                      onChange={(e) => {
                        setOtpInputs((prev) => ({
                          ...prev,
                          [req.id]: e.target.value.replace(/\D/g, "").slice(0, 4),
                        }));
                        setOtpErrors((prev) => ({ ...prev, [req.id]: "" }));
                      }}
                      className="w-40 min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={busyReqId !== null}
                      onClick={() => handleAction(req.id, "completed")}
                      className="min-h-[40px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium"
                    >
                      Confirm handover
                    </button>
                  </div>
                  {otpErrors[req.id] && (
                    <div className="text-xs text-[#B91C1C]">
                      {otpErrors[req.id]}
                    </div>
                  )}
                </div>
              )}

              {req.status === "completed" && (
                <div>
                  <button
                    type="button"
                    onClick={() => onOpenReceipt(req)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-xs font-medium text-[#18181B]"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    View receipt
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default SupplierRequestsPage;
