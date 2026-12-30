import React, { useCallback, useEffect, useState } from "react";
import {
  cleanPersonName,
  formatInr,
  formatRelativeTime,
} from "../../constants/localities.js";
import {
  fetchAdminOverview,
  fetchRequests,
} from "../../services/api.js";

function AdminOverviewPage({
  events,
  lastSyncTick,
  onNotify,
  onNavigateSection,
}) {
  const [overview, setOverview] = useState(null);
  const [recentReqs, setRecentReqs] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [ov, reqs] = await Promise.all([
        fetchAdminOverview(),
        fetchRequests(),
      ]);
      setOverview(ov);
      setRecentReqs(Array.isArray(reqs) ? reqs : []);
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load overview.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData, lastSyncTick]);

  const activeExchanges = recentReqs.filter((r) =>
    ["pending", "accepted"].includes(r.status)
  );

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            Platform overview
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Live network totals across suppliers, receivers, EV agents, and completed exchanges.
          </p>
        </div>

        {overview && (
          <div className="text-xs text-[#52525B] tabular-nums">
            <strong className="text-[#18181B]">{overview.active_suppliers}</strong> suppliers ·{" "}
            <strong className="text-[#18181B]">{overview.active_receivers}</strong> receivers ·{" "}
            <strong className="text-[#18181B]">{overview.active_agents}</strong> EV agents
          </div>
        )}
      </div>

      {/* Primary KPI Hairline Strip (No decorative circles or chart overload) */}
      <section className="bg-white border border-[#E4E4E7] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#E4E4E7] grid grid-cols-2 lg:grid-cols-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Total material diverted</div>
          <div className="text-[26px] font-semibold text-[#18181B] tabular-nums mt-1">
            {loading && !overview ? "—" : `${overview?.total_waste_diverted_kg ?? 0} kg`}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Est. carbon saved</div>
          <div className="text-[26px] font-semibold text-[#15803D] tabular-nums mt-1">
            {loading && !overview ? "—" : `${overview?.total_co2e_avoided_kg ?? 0} kg`}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Active deliveries &amp; pending</div>
          <div className="text-[26px] font-semibold text-[#18181B] tabular-nums mt-1">
            {loading && !overview
              ? "—"
              : (overview?.active_deliveries ?? 0) + (overview?.pending_orders ?? 0)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Available listings</div>
          <div className="text-[26px] font-semibold text-[#18181B] tabular-nums mt-1">
            {loading && !overview ? "—" : overview?.available_materials ?? 0}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Active Exchanges Table */}
        <section className="bg-white border border-[#E4E4E7] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#18181B]">
              Active exchanges ({activeExchanges.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection("operations")}
              className="text-xs font-medium text-[#15803D] hover:underline"
            >
              Manage dispatch &rarr;
            </button>
          </div>

          {activeExchanges.length === 0 ? (
            <div className="p-6 text-sm text-[#52525B]">
              No pending or active deliveries right now.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F8F6] border-b border-[#E4E4E7] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                    <th className="py-2.5 px-4">Batch</th>
                    <th className="py-2.5 px-4">Parties</th>
                    <th className="py-2.5 px-4">Stage</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7] text-xs">
                  {activeExchanges.slice(0, 8).map((req) => (
                    <tr key={req.id} className="hover:bg-[#F8F8F6]">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#18181B]">
                          {req.listing_title}
                        </div>
                        <div className="text-[#71717A] tabular-nums">
                          {req.requested_qty_kg} kg
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#52525B]">
                        {cleanPersonName(req.supplier_name)} &rarr;{" "}
                        {cleanPersonName(req.buyer_name)}
                      </td>
                      <td className="py-3 px-4 uppercase font-medium text-[#18181B]">
                        {req.delivery_stage.replace(/_/g, " ")}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium">
                        {req.total_amount_inr > 0
                          ? formatInr(req.total_amount_inr)
                          : "Free"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Live Network Activity */}
        <section className="bg-white border border-[#E4E4E7] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#18181B]">
              Recent network events
            </h2>
            <span className="text-xs text-[#71717A] tabular-nums">
              {events.length} logged
            </span>
          </div>

          {events.length === 0 ? (
            <div className="p-6 text-sm text-[#52525B]">
              No live activity recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E4E4E7] max-h-[360px] overflow-y-auto">
              {events.slice(0, 12).map((ev, idx) => (
                <div
                  key={`${ev.id ?? "ev"}-${idx}`}
                  className="px-5 py-3 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] font-medium uppercase text-[#15803D]">
                      {String(ev.type || "event").replace(/_/g, " ")}
                    </span>
                    <div className="text-[#18181B] mt-0.5">{ev.summary}</div>
                  </div>
                  <span className="text-[#71717A] shrink-0 tabular-nums">
                    {formatRelativeTime(ev.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default AdminOverviewPage;
