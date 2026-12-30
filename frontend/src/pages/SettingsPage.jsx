import React, { useState } from "react";
import { Check, RefreshCw } from "lucide-react";
import {
  formatInr,
  formatRelativeTime,
  HYDERABAD_LOCALITIES,
  MATERIAL_META,
  parseUtcDate,
  ROLE_META,
} from "../constants/localities.js";
import { getWebSocketBaseUrl } from "../services/api.js";

const SECTIONS = [
  { id: "account", label: "Profile & Account" },
  { id: "preferences", label: "Preferences" },
  { id: "realtime", label: "Notifications & Connection" },
  { id: "demo", label: "Demo Account Switching" },
];

function ToggleSwitch({ id, checked, onChange, label, description }) {
  return (
    <div className="py-4 px-5 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="text-sm font-medium text-[#18181B] cursor-pointer block"
        >
          {label}
        </label>
        <p className="text-xs text-[#71717A] mt-0.5">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#15803D] focus:ring-offset-1 ${
          checked ? "bg-[#15803D]" : "bg-zinc-300"
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

function SettingsPage({
  currentUser,
  prefs,
  onUpdatePref,
  onResetPrefs,
  isConnected,
  lastHeartbeat,
  onReconnectWs,
  onSwitchDemoRole,
  onLogout,
}) {
  const [activeSection, setActiveSection] = useState("account");
  const [switchingRole, setSwitchingRole] = useState(null);

  const handleDemoSwitch = async (role) => {
    setSwitchingRole(role);
    try {
      await onSwitchDemoRole(role);
    } finally {
      setSwitchingRole(null);
    }
  };

  const scrollToSection = (id) => {
    setActiveSection(id);
    const el = document.getElementById(`settings-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const roleMeta = currentUser ? ROLE_META[currentUser.role] : null;
  const formattedHeartbeat = lastHeartbeat
    ? `${parseUtcDate(lastHeartbeat).toLocaleTimeString("en-IN")} (${formatRelativeTime(
        lastHeartbeat
      )})`
    : "Waiting for heartbeat";

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
          Settings
        </h1>
        <p className="text-sm text-[#52525B] mt-0.5">
          Preferences are saved per browser tab in sessionStorage and update the app immediately.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6 items-start">
        <nav
          aria-label="Settings sections"
          className="bg-white border border-[#E4E4E7] rounded-lg p-1.5 flex md:flex-col gap-1 overflow-x-auto md:sticky md:top-20"
        >
          {SECTIONS.map((sec) => {
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className={`px-3 py-2 rounded-md text-left text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[#F4F4F2] text-[#18181B]"
                    : "text-[#52525B] hover:text-[#18181B] hover:bg-zinc-50"
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </nav>

        <div className="space-y-6 min-w-0">
          {/* 1. Profile & Account */}
          <section
            id="settings-account"
            className="bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
          >
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#18181B]">
                  Profile &amp; Account
                </h2>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Active account credentials for this browser tab.
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[40px] px-4 rounded-lg bg-white hover:bg-zinc-50 text-[#18181B] border border-zinc-300 text-xs font-medium"
              >
                Sign out
              </button>
            </div>

            {currentUser && (
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E4E4E7]">
                <div className="divide-y divide-zinc-100">
                  <div className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                    <span className="text-[#71717A]">Name</span>
                    <span className="font-medium text-[#18181B] text-right">
                      {currentUser.name}
                    </span>
                  </div>
                  <div className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                    <span className="text-[#71717A]">Email</span>
                    <span className="font-medium text-[#18181B] text-right truncate">
                      {currentUser.email}
                    </span>
                  </div>
                  <div className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                    <span className="text-[#71717A]">Account type</span>
                    <span className="font-medium text-[#15803D]">
                      {roleMeta?.label || currentUser.role}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-zinc-100">
                  <div className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                    <span className="text-[#71717A]">Locality</span>
                    <span className="font-medium text-[#18181B]">
                      {currentUser.locality}
                    </span>
                  </div>
                  <div className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                    <span className="text-[#71717A]">EcoWallet balance</span>
                    <span className="font-semibold text-[#18181B] tabular-nums">
                      {formatInr(currentUser.wallet_balance_inr, 2)}
                    </span>
                  </div>
                  <div className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                    <span className="text-[#71717A]">Trust rating</span>
                    <span className="font-medium text-[#18181B] tabular-nums">
                      ★ {Number(currentUser.trust_rating || 4.8).toFixed(1)} (
                      {currentUser.ratings_count || 0})
                    </span>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 2. Preferences */}
          <section
            id="settings-preferences"
            className="bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
          >
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#18181B]">
                  App preferences
                </h2>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Adjust language, default locality, search radius, and marketplace layout.
                </p>
              </div>
              <button
                type="button"
                onClick={onResetPrefs}
                className="min-h-[38px] px-3 rounded-lg bg-white hover:bg-zinc-50 text-[#18181B] border border-zinc-300 text-xs font-medium"
              >
                Reset preferences
              </button>
            </div>

            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-[#18181B]">Language</div>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Switches Supplier posting screens between English and Telugu.
                </p>
              </div>
              <div className="inline-flex bg-[#F4F4F2] p-0.5 rounded-lg border border-[#E4E4E7]">
                {[
                  { id: "en", label: "English" },
                  { id: "te", label: "తెలుగు (Telugu)" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdatePref("language", opt.id)}
                    className={`min-h-[36px] px-3 rounded-md text-xs font-medium transition-colors ${
                      prefs.language === opt.id
                        ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                        : "text-[#52525B]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="pref-locality"
                  className="text-sm font-medium text-[#18181B] block"
                >
                  Default locality
                </label>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Sets the search center for Marketplace and default locality when posting.
                </p>
              </div>
              <select
                id="pref-locality"
                value={prefs.defaultLocality}
                onChange={(e) => onUpdatePref("defaultLocality", e.target.value)}
                className="min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D]"
              >
                {HYDERABAD_LOCALITIES.map((loc) => (
                  <option key={loc.name} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="pref-radius"
                  className="text-sm font-medium text-[#18181B] block"
                >
                  Search radius
                </label>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Default maximum distance in kilometers for Marketplace listings.
                </p>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-64">
                <input
                  id="pref-radius"
                  type="range"
                  min="2"
                  max="25"
                  step="1"
                  value={prefs.defaultRadiusKm}
                  onChange={(e) =>
                    onUpdatePref("defaultRadiusKm", Number(e.target.value))
                  }
                  className="flex-1 eco-slider"
                />
                <span className="text-sm font-semibold text-[#18181B] tabular-nums w-12 text-right">
                  {prefs.defaultRadiusKm} km
                </span>
              </div>
            </div>

            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="pref-material"
                  className="text-sm font-medium text-[#18181B] block"
                >
                  Preferred material
                </label>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Weights Marketplace match scores toward your chosen raw material.
                </p>
              </div>
              <select
                id="pref-material"
                value={prefs.preferredMaterial}
                onChange={(e) => onUpdatePref("preferredMaterial", e.target.value)}
                className="min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D]"
              >
                <option value="">Any material</option>
                {Object.entries(MATERIAL_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="pref-layout"
                  className="text-sm font-medium text-[#18181B] block"
                >
                  Marketplace layout
                </label>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Choose side-by-side Split view, full List, or full Map view.
                </p>
              </div>
              <select
                id="pref-layout"
                value={prefs.defaultMapLayout}
                onChange={(e) => onUpdatePref("defaultMapLayout", e.target.value)}
                className="min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D]"
              >
                <option value="split">Split (list + map)</option>
                <option value="grid">List only</option>
                <option value="map">Map only</option>
              </select>
            </div>
          </section>

          {/* 3. Notifications & Connection */}
          <section
            id="settings-realtime"
            className="bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
          >
            <div className="px-5 py-4">
              <h2 className="text-base font-semibold text-[#18181B]">
                Notifications &amp; live connection
              </h2>
              <p className="text-xs text-[#71717A] mt-0.5">
                Configure live alerts, display density, and WebSocket connectivity.
              </p>
            </div>

            <ToggleSwitch
              id="pref-toasts"
              checked={Boolean(prefs.showLiveToasts)}
              onChange={(val) => onUpdatePref("showLiveToasts", val)}
              label="Live notifications"
              description="Show brief corner notifications on new listings, approvals, and completions."
            />

            <ToggleSwitch
              id="pref-urgent"
              checked={Boolean(prefs.highlightUrgent)}
              onChange={(val) => onUpdatePref("highlightUrgent", val)}
              label="Urgent listing highlights"
              description="Highlight batches expiring within 6 hours in Marketplace and Supplier views."
            />

            <ToggleSwitch
              id="pref-compact"
              checked={Boolean(prefs.compactCards)}
              onChange={(val) => onUpdatePref("compactCards", val)}
              label="Compact display"
              description="Use tighter spacing on Marketplace cards to scan more batches."
            />

            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 bg-[#F8F8F6]/60">
              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-2 font-medium text-[#18181B]">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isConnected ? "bg-[#15803D]" : "bg-[#B45309]"
                    }`}
                  />
                  <span>
                    WebSocket status:{" "}
                    {isConnected ? "Connected" : "Reconnecting"}
                  </span>
                </div>
                <div className="text-[#71717A]">
                  Socket:{" "}
                  <code className="px-1.5 py-0.5 rounded bg-white border border-[#E4E4E7] text-[#18181B]">
                    {getWebSocketBaseUrl()}
                  </code>
                </div>
                <div className="text-[#71717A] tabular-nums">
                  Last heartbeat: {formattedHeartbeat}
                </div>
              </div>

              <button
                type="button"
                onClick={onReconnectWs}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-lg bg-white hover:bg-zinc-50 text-[#18181B] border border-zinc-300 text-sm font-medium"
              >
                <RefreshCw className="w-4 h-4" />
                Reconnect WebSocket
              </button>
            </div>
          </section>

          {/* 4. Separated Demo Switching */}
          <section
            id="settings-demo"
            className="bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
          >
            <div className="px-5 py-4">
              <h2 className="text-base font-semibold text-[#18181B]">
                Demo account switching
              </h2>
              <p className="text-xs text-[#71717A] mt-0.5">
                Hackathon judging shortcut — switches only this browser tab to a seeded demo persona.
              </p>
            </div>

            <div className="p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Object.values(ROLE_META).map((item) => {
                  const active = currentUser?.role === item.role;
                  const busy = switchingRole === item.role;
                  return (
                    <button
                      key={item.role}
                      type="button"
                      disabled={busy}
                      onClick={() => handleDemoSwitch(item.role)}
                      className={`p-3.5 rounded-lg border text-left transition-colors flex items-start justify-between gap-2 ${
                        active
                          ? "border-[#15803D] bg-[#ECFDF5]"
                          : "border-[#E4E4E7] bg-white hover:bg-zinc-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#18181B]">
                          {item.label}
                        </div>
                        <div className="text-xs text-[#52525B] mt-0.5">
                          {item.demoSummary}
                        </div>
                        <div className="text-[11px] text-[#71717A] mt-1 font-mono">
                          {item.demoEmail} / demo123
                        </div>
                      </div>
                      {active && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#15803D] text-white text-[11px] font-medium shrink-0">
                          <Check className="w-3 h-3" />
                          Active
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default SettingsPage;
