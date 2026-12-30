import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import { formatRelativeTime, MATERIAL_META } from "../constants/localities.js";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "listings", label: "Listings" },
  { id: "requests", label: "Pickups" },
  { id: "completed", label: "Completed" },
];

function ActivityDrawer({ isOpen, events, onClose }) {
  const [filter, setFilter] = useState("all");

  const filteredEvents = useMemo(() => {
    if (filter === "all") return events;
    if (filter === "listings") {
      return events.filter((ev) =>
        [
          "listing_created",
          "listing_updated",
          "listing_deleted",
          "listing_expired",
        ].includes(ev.type)
      );
    }
    if (filter === "requests") {
      return events.filter((ev) =>
        [
          "request_created",
          "request_updated",
          "dispatch_updated",
          "cluster_claimed",
        ].includes(ev.type)
      );
    }
    if (filter === "completed") {
      return events.filter((ev) => ev.type === "exchange_completed");
    }
    return events;
  }, [events, filter]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div className="fixed inset-0 bg-black/30" onClick={onClose} />

      <aside className="relative z-10 w-full max-w-md bg-white h-full border-l border-zinc-200 shadow-xl flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Activity log</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Live updates from WebSocket and database
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close activity drawer"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-zinc-200 bg-[#F8F8F6] flex flex-wrap gap-1.5">
          {FILTERS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                filter === opt.id
                  ? "bg-white text-zinc-900 border border-zinc-300 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100">
          {filteredEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No activity events recorded for this filter yet.
            </div>
          ) : (
            filteredEvents.map((ev, index) => {
              const meta = ev.material_type
                ? MATERIAL_META[ev.material_type]
                : null;
              return (
                <div
                  key={`${ev.id ?? "ev"}-${index}`}
                  className="px-5 py-3.5 space-y-1 hover:bg-[#F8F8F6]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                    <span className="font-medium uppercase tracking-wide text-zinc-600">
                      {String(ev.type || "event").replace(/_/g, " ")}
                    </span>
                    <span>{formatRelativeTime(ev.timestamp)}</span>
                  </div>
                  <p className="text-xs text-zinc-900 leading-relaxed">
                    {ev.summary}
                  </p>
                  {(meta || ev.quantity_kg) && (
                    <div className="text-[11px] text-zinc-500 tabular-nums">
                      {meta ? meta.label : ""}
                      {meta && ev.quantity_kg ? " · " : ""}
                      {ev.quantity_kg ? `${ev.quantity_kg} kg` : ""}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}

export default ActivityDrawer;
