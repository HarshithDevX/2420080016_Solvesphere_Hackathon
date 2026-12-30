import React from "react";
import { Bell, LogOut, Recycle } from "lucide-react";
import {
  cleanPersonName,
  formatInr,
  ROLE_META,
} from "../constants/localities.js";

function PortalHeader({
  currentUser,
  navItems,
  activeSection,
  onSelectSection,
  isConnected,
  onReconnectWs,
  unreadCount,
  onOpenActivity,
  onLogout,
  showWallet = true,
}) {
  const roleMeta = ROLE_META[currentUser?.role] || {
    portalTitle: "EcoConnect",
    label: currentUser?.role || "",
  };
  const displayName = cleanPersonName(currentUser?.name);

  return (
    <header className="bg-white border-b border-[#E4E4E7] sticky top-0 z-40 no-print">
      <div className="max-w-[1440px] w-full mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
        {/* Left: Brand + Role Context + Live Dot */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => onSelectSection(navItems[0]?.id)}
            className="flex items-center gap-2 text-left"
          >
            <div className="w-7 h-7 rounded-md bg-[#15803D] text-white flex items-center justify-center shrink-0">
              <Recycle className="w-4 h-4" />
            </div>
            <span className="text-sm sm:text-base font-semibold tracking-tight text-[#18181B]">
              EcoConnect
            </span>
          </button>

          <span className="hidden sm:inline text-xs text-[#71717A] border-l border-[#E4E4E7] pl-2.5 whitespace-nowrap">
            {roleMeta.portalTitle}
          </span>

          <button
            type="button"
            onClick={onReconnectWs}
            title={isConnected ? "WebSocket connected" : "Reconnecting — click to retry"}
            className="hidden md:inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-md hover:bg-zinc-100 text-[#52525B] shrink-0"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isConnected ? "bg-[#15803D]" : "bg-[#B45309]"
              }`}
            />
            <span className={isConnected ? "text-[#15803D]" : "text-[#B45309]"}>
              {isConnected ? "Live" : "Offline"}
            </span>
          </button>
        </div>

        {/* Center: Strictly Role-Scoped Underline Navigation (Desktop lg+) */}
        <nav
          aria-label={roleMeta.portalTitle}
          className="hidden lg:flex items-center h-full gap-5"
        >
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`h-full inline-flex items-center gap-1.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  active
                    ? "border-[#15803D] text-[#18181B]"
                    : "border-transparent text-[#52525B] hover:text-[#18181B]"
                }`}
              >
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 text-[11px] font-medium tabular-nums leading-none">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Wallet + Activity Bell + User + Sign Out */}
        <div className="flex items-center gap-2 shrink-0">
          {showWallet && currentUser && currentUser.role !== "admin" && (
            <button
              type="button"
              onClick={() =>
                onSelectSection(
                  currentUser.role === "buyer" ? "wallet" : "earnings"
                )
              }
              title="View EcoWallet"
              className="hidden sm:inline-block text-sm font-medium text-[#18181B] tabular-nums px-2 py-1 rounded-md hover:bg-zinc-100"
            >
              {formatInr(currentUser.wallet_balance_inr)}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenActivity}
            aria-label="Activity notifications"
            className="relative w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#52525B] hover:text-[#18181B] hover:bg-zinc-100 transition-colors"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#B91C1C]" />
            )}
          </button>

          <span className="hidden xl:inline text-xs text-[#52525B] max-w-[140px] truncate border-l border-[#E4E4E7] pl-2.5">
            {displayName}
          </span>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-medium text-[#18181B] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 text-[#52525B]" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* Responsive Narrow / Split-Screen Nav Strip (< lg) */}
      <nav
        aria-label={`${roleMeta.portalTitle} mobile navigation`}
        className="lg:hidden border-t border-[#E4E4E7] bg-white px-3 flex items-center gap-4 overflow-x-auto"
      >
        {navItems.map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`py-2.5 inline-flex items-center gap-1.5 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 ${
                active
                  ? "border-[#15803D] text-[#18181B]"
                  : "border-transparent text-[#52525B]"
              }`}
            >
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 text-[10px] tabular-nums leading-none">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}

export default PortalHeader;
