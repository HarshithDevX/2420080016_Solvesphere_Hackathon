import React, { useEffect, useState } from "react";
import { parseUtcDate } from "../constants/localities.js";

function formatRemaining(ms) {
  if (!Number.isFinite(ms) || ms <= 0) {
    return { text: "Expired", tone: "expired" };
  }

  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, "0");

  if (totalSeconds <= 6 * 3600) {
    return {
      text: `${hours}h ${pad(minutes)}m ${pad(seconds)}s left`,
      tone: "critical",
    };
  }

  if (totalSeconds <= 24 * 3600) {
    return {
      text: `${hours}h ${pad(minutes)}m left`,
      tone: "high",
    };
  }

  return {
    text: `${days}d ${hours}h left`,
    tone: "normal",
  };
}

function ExpiryTimer({ expiresAt, highlightUrgent = true }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const targetDate = parseUtcDate(expiresAt);
  const remainingMs = Number.isNaN(targetDate.getTime())
    ? 0
    : targetDate.getTime() - nowMs;
  const { text, tone } = formatRemaining(remainingMs);

  const toneClass =
    tone === "expired"
      ? "text-zinc-500"
      : tone === "critical" && highlightUrgent
      ? "text-[#B91C1C] font-medium"
      : tone === "high"
      ? "text-[#B45309] font-medium"
      : "text-zinc-600";

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs tabular-nums whitespace-nowrap ${toneClass}`}>
      {tone === "critical" && highlightUrgent && (
        <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C] shrink-0" />
      )}
      <span>{text}</span>
    </span>
  );
}

export default ExpiryTimer;
