import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Trash2 } from "lucide-react";
import ExpiryTimer from "../../components/ExpiryTimer.jsx";
import {
  cleanPersonName,
  formatInr,
  MATERIAL_META,
} from "../../constants/localities.js";
import {
  assignRequestAgent,
  deleteListing,
  fetchAdminUsers,
  fetchListings,
  fetchRequests,
} from "../../services/api.js";

const LISTING_STATUSES = ["all", "available", "reserved", "completed", "expired"];

function AdminDispatchModerationPage({
  prefs,
  lastSyncTick,
  onNotify,
}) {
  const [subTab, setSubTab] = useState("listings"); // "listings" | "dispatch"
  const [listings, setListings] = useState([]);
  const [requests, setRequests] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const [dispatchFilter, setDispatchFilter] = useState("active"); // "active" | "completed" | "all"
  const [agentChoices, setAgentChoices] = useState({});
  const [assigningId, setAssigningId] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [listData, reqData, agentList] = await Promise.all([
        fetchListings({ status: "all" }),
        fetchRequests(),
        fetchAdminUsers("agent"),
      ]);
      setListings(Array.isArray(listData) ? listData : []);
      setRequests(Array.isArray(reqData) ? reqData : []);
      setAgents((Array.isArray(agentList) ? agentList : []).filter((a) => a.is_active));
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load operations data.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData, lastSyncTick]);

  const filteredListings = useMemo(() => {
    return listings.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.supplier_name.toLowerCase().includes(q) ||
          item.locality.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [listings, statusFilter, search]);

  const dispatchJobs = useMemo(() => {
    const valid = requests.filter((r) => ["accepted", "completed"].includes(r.status));
    if (dispatchFilter === "active") return valid.filter((r) => r.status === "accepted");
    if (dispatchFilter === "completed") return valid.filter((r) => r.status === "completed");
    return valid;
  }, [requests, dispatchFilter]);

  const handleConfirmDelete = async (id) => {
    setDeletingId(id);
    try {
      await deleteListing(id);
      setConfirmDeleteId(null);
      loadData();
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not delete listing.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleAssignAgent = async (reqId) => {
    const agentId = Number(agentChoices[reqId] || agents[0]?.id);
    if (!agentId) {
      if (onNotify) onNotify("error", "No active EV Agents available.");
      return;
    }
    setAssigningId(reqId);
    try {
      await assignRequestAgent(reqId, agentId);
      loadData();
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Assignment failed.");
    } finally {
      setAssigningId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            Listings &amp; dispatch overview
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Moderate marketplace listings and assign EV agents to accepted pickups.
          </p>
        </div>

        <div className="inline-flex bg-[#F4F4F2] p-0.5 rounded-lg border border-[#E4E4E7]">
          <button
            type="button"
            onClick={() => setSubTab("listings")}
            className={`min-h-[38px] px-3.5 rounded-md text-xs font-medium ${
              subTab === "listings"
                ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                : "text-[#52525B]"
            }`}
          >
            Listing moderation ({listings.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("dispatch")}
            className={`min-h-[38px] px-3.5 rounded-md text-xs font-medium ${
              subTab === "dispatch"
                ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                : "text-[#52525B]"
            }`}
          >
            Dispatch overview ({dispatchJobs.length})
          </button>
        </div>
      </div>

      {subTab === "listings" ? (
        <div className="space-y-4">
          <div className="bg-white border border-[#E4E4E7] rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, supplier, locality..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-zinc-300 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {LISTING_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium capitalize ${
                    statusFilter === st
                      ? "border-[#15803D] bg-[#ECFDF5] text-[#15803D]"
                      : "border-[#E4E4E7] bg-white text-[#52525B]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <section className="bg-white border border-[#E4E4E7] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            {loading ? (
              <div className="p-6 text-xs text-[#71717A]">Loading listings...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8F8F6] border-b border-[#E4E4E7] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                      <th className="py-3 px-4">Batch &amp; supplier</th>
                      <th className="py-3 px-4">Material</th>
                      <th className="py-3 px-4">Weight &amp; price</th>
                      <th className="py-3 px-4">Locality</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Remaining</th>
                      <th className="py-3 px-4 text-right">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E4E7] text-xs">
                    {filteredListings.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[#71717A]">
                          No listings match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredListings.map((item) => {
                        const isConfirm = confirmDeleteId === item.id;
                        return (
                          <tr key={item.id} className="hover:bg-[#F8F8F6]">
                            <td className="py-3 px-4">
                              <div className="font-medium text-[#18181B]">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-[#71717A]">
                                {cleanPersonName(item.supplier_name)}
                                {item.is_demo_data ? " · Demo" : ""}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-[#52525B]">
                              {MATERIAL_META[item.material_type]?.label ||
                                item.material_type}
                            </td>
                            <td className="py-3 px-4 tabular-nums">
                              <span className="font-medium">{item.quantity_kg} kg</span>
                              {" · "}
                              <span className="text-[#52525B]">
                                {item.pricing_mode === "paid"
                                  ? `${formatInr(item.effective_price_per_kg_inr)}/kg`
                                  : "Free"}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-[#52525B]">{item.locality}</td>
                            <td className="py-3 px-4 uppercase font-medium">
                              {item.status}
                            </td>
                            <td className="py-3 px-4">
                              {item.status === "completed" ? (
                                <span className="text-[#15803D]">Completed</span>
                              ) : (
                                <ExpiryTimer
                                  expiresAt={item.expires_at}
                                  highlightUrgent={Boolean(prefs.highlightUrgent)}
                                />
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              {isConfirm ? (
                                <div className="inline-flex gap-1.5">
                                  <button
                                    type="button"
                                    disabled={deletingId === item.id}
                                    onClick={() => handleConfirmDelete(item.id)}
                                    className="px-2.5 py-1 rounded bg-[#B91C1C] text-white text-[11px] font-medium"
                                  >
                                    Confirm?
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2.5 py-1 rounded bg-white border border-zinc-300 text-zinc-700 text-[11px] font-medium"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-zinc-300 bg-white hover:text-[#B91C1C] text-[11px] font-medium"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Remove
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "active", label: "Active pickups" },
              { id: "completed", label: "Completed" },
              { id: "all", label: "All" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDispatchFilter(t.id)}
                className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium ${
                  dispatchFilter === t.id
                    ? "border-[#15803D] bg-[#ECFDF5] text-[#15803D]"
                    : "border-[#E4E4E7] bg-white text-[#52525B]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <section className="bg-white border border-[#E4E4E7] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F8F6] border-b border-[#E4E4E7] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                    <th className="py-3 px-4">Job</th>
                    <th className="py-3 px-4">Route</th>
                    <th className="py-3 px-4">Stage</th>
                    <th className="py-3 px-4">Assigned EV Agent</th>
                    <th className="py-3 px-4 text-right">Dispatch assignment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7] text-xs">
                  {dispatchJobs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#71717A]">
                        No deliveries in this queue.
                      </td>
                    </tr>
                  ) : (
                    dispatchJobs.map((job) => (
                      <tr key={job.id} className="hover:bg-[#F8F8F6]">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#18181B]">
                            #{job.id} · {job.listing_title}
                          </div>
                          <div className="text-[#71717A] tabular-nums">
                            {job.requested_qty_kg} kg
                            {job.total_amount_inr > 0
                              ? ` · ${formatInr(job.total_amount_inr)} escrow`
                              : " · Free"}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[#52525B] tabular-nums">
                          {job.listing_locality} &rarr; {job.buyer_locality} (
                          {job.route_distance_km.toFixed(1)} km)
                        </td>
                        <td className="py-3 px-4 uppercase font-medium">
                          {job.delivery_stage.replace(/_/g, " ")}
                        </td>
                        <td className="py-3 px-4 text-[#18181B]">
                          {job.assigned_agent_name
                            ? cleanPersonName(job.assigned_agent_name)
                            : "Unassigned (open queue)"}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {job.status === "accepted" && agents.length > 0 ? (
                            <div className="inline-flex items-center gap-1.5">
                              <select
                                value={
                                  agentChoices[job.id] ??
                                  job.assigned_agent_id ??
                                  agents[0].id
                                }
                                onChange={(e) =>
                                  setAgentChoices((prev) => ({
                                    ...prev,
                                    [job.id]: e.target.value,
                                  }))
                                }
                                className="min-h-[34px] px-2 rounded border border-zinc-300 bg-white text-xs"
                              >
                                {agents.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {cleanPersonName(a.name)} ({a.locality})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={assigningId === job.id}
                                onClick={() => handleAssignAgent(job.id)}
                                className="min-h-[34px] px-2.5 rounded bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium"
                              >
                                Assign
                              </button>
                            </div>
                          ) : (
                            <span className="text-[#71717A]">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default AdminDispatchModerationPage;
