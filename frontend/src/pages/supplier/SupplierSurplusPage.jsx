import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import ExpiryTimer from "../../components/ExpiryTimer.jsx";
import { formatInr, MATERIAL_META } from "../../constants/localities.js";
import { deleteListing, fetchListings } from "../../services/api.js";

const STATUS_TABS = [
  { id: "all", label: "All" },
  { id: "available", label: "Available" },
  { id: "reserved", label: "Reserved" },
  { id: "completed", label: "Completed" },
];

function SupplierSurplusPage({
  prefs,
  lastSyncTick,
  onNotify,
  onGoPost,
  onMutated,
}) {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadListings = useCallback(async () => {
    try {
      const data = await fetchListings({ status: "all" });
      setListings(Array.isArray(data) ? data : []);
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load surplus.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadListings();
  }, [loadListings, lastSyncTick]);

  const visible = useMemo(() => {
    const rank = { available: 0, reserved: 1, expired: 2, completed: 3 };
    const filtered =
      tab === "all" ? listings : listings.filter((l) => l.status === tab);
    return [...filtered].sort((a, b) => {
      const diff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (diff !== 0) return diff;
      return Number(a.hours_remaining || 0) - Number(b.hours_remaining || 0);
    });
  }, [listings, tab]);

  const handleConfirmDelete = async (id) => {
    setDeletingId(id);
    try {
      await deleteListing(id);
      setConfirmDeleteId(null);
      loadListings();
      if (onMutated) onMutated();
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not remove batch.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            My active surplus
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Track remaining pickup windows, current prices, and cancel unused listings.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-[#F4F4F2] p-0.5 rounded-lg border border-[#E4E4E7]">
            {STATUS_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[36px] px-3 rounded-md text-xs font-medium ${
                  tab === t.id
                    ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : "text-[#52525B]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onGoPost}
            className="min-h-[40px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium"
          >
            Post surplus
          </button>
        </div>
      </div>

      <section className="bg-white border border-[#E4E4E7] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        {loading ? (
          <div className="p-6 text-xs text-[#71717A]">Loading surplus list...</div>
        ) : visible.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-[#52525B]">
              No listings found under this filter; post a batch to match with nearby receivers.
            </p>
            <button
              type="button"
              onClick={onGoPost}
              className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium"
            >
              Post surplus
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F8F6] border-b border-[#E4E4E7] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                  <th className="py-3 px-4">Batch</th>
                  <th className="py-3 px-4">Material</th>
                  <th className="py-3 px-4">Weight</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Remaining</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] text-xs">
                {visible.map((item) => {
                  const isConfirm = confirmDeleteId === item.id;
                  const meta =
                    MATERIAL_META[item.material_type] || MATERIAL_META.food_scraps;
                  return (
                    <tr key={item.id} className="hover:bg-[#F8F8F6]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#18181B] text-sm">
                          {item.title}
                        </div>
                        <div className="text-[#71717A]">{item.locality}</div>
                      </td>
                      <td className="py-3 px-4 text-[#52525B]">{meta.label}</td>
                      <td className="py-3 px-4 font-medium tabular-nums">
                        {item.quantity_kg} kg
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        {item.pricing_mode === "paid"
                          ? `${formatInr(item.effective_price_per_kg_inr)}/kg`
                          : "Free"}
                      </td>
                      <td className="py-3 px-4 uppercase font-medium">
                        {item.status}
                      </td>
                      <td className="py-3 px-4">
                        {item.status === "completed" ? (
                          <span className="text-[#15803D] font-medium">Completed</span>
                        ) : (
                          <ExpiryTimer
                            expiresAt={item.expires_at}
                            highlightUrgent={Boolean(prefs.highlightUrgent)}
                          />
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {item.status !== "completed" ? (
                          isConfirm ? (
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
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-zinc-300 bg-white hover:text-[#B91C1C] text-zinc-700 font-medium"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          )
                        ) : (
                          <span className="text-[#71717A]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default SupplierSurplusPage;
