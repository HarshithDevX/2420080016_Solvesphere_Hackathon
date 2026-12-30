import React from "react";
import { X } from "lucide-react";

function ToastStack({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)] pointer-events-none no-print">
      {toasts.map((toast) => {
        const isError =
          toast.type === "error" || toast.type === "listing_expired";
        return (
          <div
            key={toast.toastId}
            className={`pointer-events-auto flex items-start justify-between gap-3 px-3.5 py-3 rounded-lg bg-white border shadow-md ${
              isError ? "border-red-200" : "border-zinc-200"
            }`}
          >
            <div className="min-w-0">
              <div
                className={`text-[11px] font-medium uppercase tracking-wide ${
                  isError ? "text-[#B91C1C]" : "text-[#15803D]"
                }`}
              >
                {String(toast.type || "update").replace(/_/g, " ")}
              </div>
              <p className="text-xs text-zinc-800 leading-snug mt-0.5 break-words">
                {toast.summary}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.toastId)}
              aria-label="Dismiss alert"
              className="text-zinc-400 hover:text-zinc-700 p-0.5 rounded shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default ToastStack;
