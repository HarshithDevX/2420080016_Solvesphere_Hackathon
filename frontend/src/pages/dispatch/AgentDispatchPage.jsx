import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, FileText, Loader2 } from "lucide-react";
import {
  cleanPersonName,
  formatInr,
  formatRelativeTime,
  MATERIAL_META,
} from "../../constants/localities.js";
import { fetchRequests, updateRequestStatus } from "../../services/api.js";

const PROGRESSION_STEPS = [
  "Accepted",
  "In transit",
  "OTP verified",
  "Completed",
];

function getProgressionIndex(job) {
  if (job.status === "completed") return 3;
  if (job.delivery_stage === "otp_verified") return 2;
  if (
    ["in_transit", "arrived_at_receiver"].includes(job.delivery_stage)
  ) {
    return 1;
  }
  return 0;
}

function AgentDispatchPage({
  view = "active", // "active" | "completed"
  currentUser,
  lastSyncTick,
  onNotify,
  onOpenReceipt,
}) {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [otpInputs, setOtpInputs] = useState({});
  const [otpErrors, setOtpErrors] = useState({});

  const loadJobs = useCallback(async () => {
    try {
      const data = await fetchRequests();
      setJobs(Array.isArray(data) ? data : []);
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load pickups.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs, lastSyncTick]);

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status === "accepted"),
    [jobs]
  );
  const completedJobs = useMemo(
    () => jobs.filter((j) => j.status === "completed"),
    [jobs]
  );

  const visibleJobs = view === "completed" ? completedJobs : activeJobs;

  const advanceStage = async (jobId, nextStatus, extra = {}) => {
    setOtpErrors((prev) => ({ ...prev, [jobId]: "" }));
    setBusyId(`${jobId}-${nextStatus}`);
    try {
      await updateRequestStatus(jobId, nextStatus, extra);
      if (nextStatus === "otp_verified" || nextStatus === "completed") {
        setOtpInputs((prev) => ({ ...prev, [jobId]: "" }));
      }
      loadJobs();
    } catch (err) {
      if (nextStatus === "otp_verified") {
        setOtpErrors((prev) => ({
          ...prev,
          [jobId]: err.message || "Invalid 4-digit Pickup OTP",
        }));
      } else if (onNotify) {
        onNotify("error", err.message || "Could not update pickup.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyOtp = (jobId) => {
    const code = (otpInputs[jobId] || "").trim();
    if (!/^\d{4}$/.test(code)) {
      setOtpErrors((prev) => ({
        ...prev,
        [jobId]: "Enter the 4-digit OTP shown by the receiver.",
      }));
      return;
    }
    advanceStage(jobId, "otp_verified", { otp: code });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            {view === "completed" ? "Completed deliveries" : "Assigned & active pickups"}
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            {view === "completed"
              ? "Handover history verified by receiver OTP."
              : "Collect batch from supplier dock, verify receiver OTP, and mark delivery complete."}
          </p>
        </div>

        <div className="text-xs text-[#52525B] tabular-nums">
          <strong className="text-[#18181B]">{activeJobs.length}</strong> active ·{" "}
          <strong className="text-[#15803D]">{completedJobs.length}</strong> completed
        </div>
      </div>

      {loading ? (
        <div className="h-40 rounded-lg bg-white border border-[#E4E4E7] animate-pulse" />
      ) : visibleJobs.length === 0 ? (
        <div className="bg-white border border-[#E4E4E7] rounded-lg p-8 text-center">
          <p className="text-sm text-[#52525B]">
            {view === "completed"
              ? "No deliveries completed yet."
              : "No active pickups assigned right now; newly accepted or dispatched jobs appear here automatically."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleJobs.map((job) => {
            const meta =
              MATERIAL_META[job.material_type] || MATERIAL_META.food_scraps;
            const stepIdx = getProgressionIndex(job);
            const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${job.supplier_lat},${job.supplier_lng}&destination=${job.buyer_lat},${job.buyer_lng}`;

            return (
              <article
                key={job.id}
                className="bg-white border border-[#E4E4E7] rounded-lg p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-[#71717A] tabular-nums">
                      Pickup #{job.id} · {meta.label} · {job.requested_qty_kg} kg ·{" "}
                      {job.route_distance_km.toFixed(1)} km
                    </div>
                    <h2 className="text-[15px] font-semibold text-[#18181B] mt-0.5">
                      {job.listing_title}
                    </h2>
                  </div>

                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] hover:underline shrink-0"
                  >
                    Route directions
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {/* Supplier & Receiver Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-[#F8F8F6] border border-[#E4E4E7] text-xs">
                  <div>
                    <div className="text-[#71717A]">1. Collect from supplier</div>
                    <div className="font-semibold text-[#18181B] mt-0.5">
                      {cleanPersonName(job.supplier_name)}
                    </div>
                    <div className="text-[#52525B]">{job.listing_locality}</div>
                  </div>
                  <div>
                    <div className="text-[#71717A]">2. Deliver to receiver</div>
                    <div className="font-semibold text-[#18181B] mt-0.5">
                      {cleanPersonName(job.buyer_name)}
                    </div>
                    <div className="text-[#52525B]">
                      {job.buyer_locality}
                      {job.total_amount_inr > 0
                        ? ` · ${formatInr(job.total_amount_inr, 2)} escrow`
                        : " · Free"}
                    </div>
                  </div>
                </div>

                {/* Exact Progression: Accepted -> In transit -> OTP verified -> Completed */}
                <div className="grid grid-cols-4 gap-1.5">
                  {PROGRESSION_STEPS.map((label, idx) => (
                    <div key={label} className="space-y-1">
                      <div
                        className={`h-1.5 rounded-full ${
                          idx <= stepIdx ? "bg-[#15803D]" : "bg-zinc-200"
                        }`}
                      />
                      <div
                        className={`text-[11px] ${
                          idx <= stepIdx
                            ? "text-[#18181B] font-medium"
                            : "text-[#71717A]"
                        }`}
                      >
                        {label}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Unambiguous Next Action */}
                <div className="pt-3 border-t border-zinc-100">
                  {stepIdx === 0 && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        advanceStage(job.id, "in_transit", {
                          agent_name: currentUser.name,
                        })
                      }
                      className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2"
                    >
                      {busyId === `${job.id}-in_transit` && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )}
                      Start pickup (mark in transit)
                    </button>
                  )}

                  {stepIdx === 1 && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#18181B]">
                        Next: Enter 4-digit OTP from receiver to verify handover
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          placeholder="4-digit OTP"
                          value={otpInputs[job.id] || ""}
                          onChange={(e) => {
                            setOtpInputs((prev) => ({
                              ...prev,
                              [job.id]: e.target.value.replace(/\D/g, "").slice(0, 4),
                            }));
                            setOtpErrors((prev) => ({ ...prev, [job.id]: "" }));
                          }}
                          className="w-36 min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm font-medium tabular-nums focus:outline-none focus:border-[#15803D]"
                        />
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => handleVerifyOtp(job.id)}
                          className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2"
                        >
                          {busyId === `${job.id}-otp_verified` && (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          )}
                          Verify pickup OTP
                        </button>
                      </div>
                      {otpErrors[job.id] && (
                        <div className="text-xs text-[#B91C1C]">
                          {otpErrors[job.id]}
                        </div>
                      )}
                    </div>
                  )}

                  {stepIdx === 2 && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#15803D]">
                        OTP verified — ready to close job and release escrow
                      </span>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => advanceStage(job.id, "completed")}
                        className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2"
                      >
                        {busyId === `${job.id}-completed` && (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        )}
                        Complete delivery
                      </button>
                    </div>
                  )}

                  {stepIdx === 3 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#15803D] font-medium">
                        Completed · {formatRelativeTime(job.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(job)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-[#18181B] font-medium"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        View receipt
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default AgentDispatchPage;
