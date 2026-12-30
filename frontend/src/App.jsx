import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import ActivityDrawer from "./components/ActivityDrawer.jsx";
import AuthScreen from "./components/AuthScreen.jsx";
import PortalHeader from "./components/PortalHeader.jsx";
import ReceiptModal from "./components/ReceiptModal.jsx";
import ToastStack from "./components/ToastStack.jsx";
import { ROLE_META } from "./constants/localities.js";
import { usePreferences } from "./hooks/usePreferences.js";
import { useRealtime } from "./hooks/useRealtime.js";
import AdminDispatchModerationPage from "./pages/admin/AdminDispatchModerationPage.jsx";
import AdminFinancePage from "./pages/admin/AdminFinancePage.jsx";
import AdminImpactPage from "./pages/admin/AdminImpactPage.jsx";
import AdminOverviewPage from "./pages/admin/AdminOverviewPage.jsx";
import AdminUsersPage from "./pages/admin/AdminUsersPage.jsx";
import AgentDispatchPage from "./pages/dispatch/AgentDispatchPage.jsx";
import ReceiverMarketplace from "./pages/receiver/ReceiverMarketplace.jsx";
import ReceiverPickups from "./pages/receiver/ReceiverPickups.jsx";
import ReceiverWallet from "./pages/receiver/ReceiverWallet.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import SupplierEarningsPage from "./pages/supplier/SupplierEarningsPage.jsx";
import SupplierPostPage from "./pages/supplier/SupplierPostPage.jsx";
import SupplierRequestsPage from "./pages/supplier/SupplierRequestsPage.jsx";
import SupplierSurplusPage from "./pages/supplier/SupplierSurplusPage.jsx";
import {
  checkHealth,
  clearSession,
  demoLogin,
  fetchCurrentUser,
  fetchListings,
  fetchRequests,
  getStoredToken,
  getStoredUser,
} from "./services/api.js";

const SECTION_STORAGE_KEY = "ecoconnect_section";

function readSection(fallback) {
  try {
    return window.sessionStorage.getItem(SECTION_STORAGE_KEY) || fallback;
  } catch {
    return fallback;
  }
}

function writeSection(section) {
  try {
    window.sessionStorage.setItem(SECTION_STORAGE_KEY, section);
  } catch {
    // ignore
  }
}

function getDefaultSection(role) {
  return ROLE_META[role]?.defaultSection || "marketplace";
}

function getAllowedSections(role) {
  switch (role) {
    case "buyer":
      return ["marketplace", "pickups", "wallet", "settings"];
    case "supplier":
      return ["post", "surplus", "requests", "earnings", "settings"];
    case "agent":
      return ["active", "completed", "settings"];
    case "admin":
      return ["overview", "operations", "users", "finance", "impact", "settings"];
    default:
      return [];
  }
}

function App() {
  const { prefs, updatePref, resetPrefs } = usePreferences();
  const [currentUser, setCurrentUser] = useState(() => getStoredUser());
  const [section, setSectionState] = useState(() =>
    readSection(getDefaultSection(getStoredUser()?.role))
  );
  const [authReady, setAuthReady] = useState(false);
  const [backendOffline, setBackendOffline] = useState(false);

  const [activityOpen, setActivityOpen] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState(null);
  const [localRefreshTick, setLocalRefreshTick] = useState(0);
  const [badges, setBadges] = useState({
    activePickups: 0,
    activeSurplus: 0,
    pendingRequests: 0,
    activeDeliveries: 0,
  });

  const setSection = useCallback((nextSec) => {
    setSectionState(nextSec);
    writeSection(nextSec);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const authKey = currentUser ? `${currentUser.id}-${currentUser.role}` : "anon";
  const {
    isConnected,
    lastHeartbeat,
    events,
    unreadCount,
    clearUnread,
    toasts,
    dismissToast,
    pushToast,
    lastSyncTick,
    reconnectNow,
  } = useRealtime(authKey, Boolean(prefs.showLiveToasts));

  const combinedSyncTick = lastSyncTick + localRefreshTick;

  const verifySession = useCallback(async () => {
    try {
      await checkHealth();
      setBackendOffline(false);
    } catch {
      setBackendOffline(true);
    }

    const token = getStoredToken();
    if (token) {
      try {
        const fresh = await fetchCurrentUser();
        setCurrentUser(fresh);
        const allowed = getAllowedSections(fresh.role);
        setSectionState((prev) =>
          allowed.includes(prev) ? prev : getDefaultSection(fresh.role)
        );
      } catch {
        clearSession();
        setCurrentUser(null);
      }
    } else {
      setCurrentUser(null);
    }
    setAuthReady(true);
  }, []);

  useEffect(() => {
    verifySession();
  }, [verifySession]);

  // Keep user wallet and role-specific navbar counters synchronized cleanly
  const syncUserAndCounts = useCallback(async () => {
    if (!currentUser || !getStoredToken()) {
      setBadges({
        activePickups: 0,
        activeSurplus: 0,
        pendingRequests: 0,
        activeDeliveries: 0,
      });
      return;
    }

    try {
      const fresh = await fetchCurrentUser();
      if (fresh) setCurrentUser(fresh);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        clearSession();
        setCurrentUser(null);
        return;
      }
    }

    try {
      const reqs = await fetchRequests();
      const reqList = Array.isArray(reqs) ? reqs : [];
      if (currentUser.role === "buyer") {
        setBadges((prev) => ({
          ...prev,
          activePickups: reqList.filter((r) =>
            ["pending", "accepted"].includes(r.status)
          ).length,
        }));
      } else if (currentUser.role === "supplier") {
        const supListings = await fetchListings({ status: "available" }).catch(
          () => []
        );
        setBadges((prev) => ({
          ...prev,
          activeSurplus: Array.isArray(supListings) ? supListings.length : 0,
          pendingRequests: reqList.filter((r) => r.status === "pending").length,
        }));
      } else if (currentUser.role === "agent") {
        setBadges((prev) => ({
          ...prev,
          activeDeliveries: reqList.filter((r) => r.status === "accepted").length,
        }));
      }
    } catch {
      // ignore background count sync errors
    }
  }, [currentUser?.id, currentUser?.role]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    syncUserAndCounts();
  }, [syncUserAndCounts, combinedSyncTick]);

  const handleAuthSuccess = useCallback(
    (user, { keepSettings = false } = {}) => {
      setCurrentUser(user);
      const nextSection = keepSettings
        ? "settings"
        : getDefaultSection(user.role);
      setSection(nextSection);
      pushToast(
        "signed_in",
        `Signed in to ${ROLE_META[user.role]?.portalTitle || "EcoConnect"}`
      );
    },
    [pushToast, setSection]
  );

  const handleLogout = useCallback(() => {
    clearSession();
    try {
      window.sessionStorage.removeItem(SECTION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setActivityOpen(false);
  }, []);

  const handleSwitchDemoRole = useCallback(
    async (role) => {
      try {
        const data = await demoLogin(role);
        handleAuthSuccess(data.user, { keepSettings: section === "settings" });
      } catch (err) {
        pushToast("error", err.message || "Could not switch demo account.", undefined, true);
      }
    },
    [handleAuthSuccess, pushToast, section]
  );

  const navItems = useMemo(() => {
    if (!currentUser) return [];
    switch (currentUser.role) {
      case "buyer":
        return [
          { id: "marketplace", label: "Marketplace", badge: 0 },
          { id: "pickups", label: "My Pickups", badge: badges.activePickups },
          { id: "wallet", label: "Wallet & Receipts", badge: 0 },
          { id: "settings", label: "Settings", badge: 0 },
        ];
      case "supplier":
        return [
          { id: "post", label: "Post Surplus", badge: 0 },
          { id: "surplus", label: "My Surplus", badge: badges.activeSurplus },
          { id: "requests", label: "Pickup Requests", badge: badges.pendingRequests },
          { id: "earnings", label: "Earnings", badge: 0 },
          { id: "settings", label: "Settings", badge: 0 },
        ];
      case "agent":
        return [
          { id: "active", label: "Active Pickups", badge: badges.activeDeliveries },
          { id: "completed", label: "Completed", badge: 0 },
          { id: "settings", label: "Settings", badge: 0 },
        ];
      case "admin":
        return [
          { id: "overview", label: "Overview", badge: 0 },
          { id: "operations", label: "Listings & Dispatch", badge: 0 },
          { id: "users", label: "Users", badge: 0 },
          { id: "finance", label: "Finance", badge: 0 },
          { id: "impact", label: "Impact", badge: 0 },
          { id: "settings", label: "Settings", badge: 0 },
        ];
      default:
        return [];
    }
  }, [currentUser, badges]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F8F6] flex items-center justify-center text-sm text-[#52525B]">
        Loading EcoConnect...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <AuthScreen
          backendOffline={backendOffline}
          onRetryHealth={verifySession}
          onAuthSuccess={(user) => handleAuthSuccess(user)}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const allowed = getAllowedSections(currentUser.role);
  const effectiveSection = allowed.includes(section)
    ? section
    : getDefaultSection(currentUser.role);

  let portalContent = null;

  if (effectiveSection === "settings") {
    portalContent = (
      <SettingsPage
        currentUser={currentUser}
        prefs={prefs}
        onUpdatePref={updatePref}
        onResetPrefs={resetPrefs}
        isConnected={isConnected}
        lastHeartbeat={lastHeartbeat}
        onReconnectWs={reconnectNow}
        onSwitchDemoRole={handleSwitchDemoRole}
        onLogout={handleLogout}
      />
    );
  } else if (currentUser.role === "buyer") {
    if (effectiveSection === "pickups") {
      portalContent = (
        <ReceiverPickups
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
          onOpenReceipt={setReceiptTarget}
          onBrowseMarketplace={() => setSection("marketplace")}
        />
      );
    } else if (effectiveSection === "wallet") {
      portalContent = (
        <ReceiverWallet
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
          onOpenReceipt={setReceiptTarget}
        />
      );
    } else {
      portalContent = (
        <ReceiverMarketplace
          currentUser={currentUser}
          prefs={prefs}
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
          onOrderCreated={() => setLocalRefreshTick((t) => t + 1)}
        />
      );
    }
  } else if (currentUser.role === "supplier") {
    if (effectiveSection === "surplus") {
      portalContent = (
        <SupplierSurplusPage
          prefs={prefs}
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
          onGoPost={() => setSection("post")}
          onMutated={() => setLocalRefreshTick((t) => t + 1)}
        />
      );
    } else if (effectiveSection === "requests") {
      portalContent = (
        <SupplierRequestsPage
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
          onOpenReceipt={setReceiptTarget}
          onMutated={() => setLocalRefreshTick((t) => t + 1)}
        />
      );
    } else if (effectiveSection === "earnings") {
      portalContent = (
        <SupplierEarningsPage
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
          onOpenReceipt={setReceiptTarget}
        />
      );
    } else {
      portalContent = (
        <SupplierPostPage
          currentUser={currentUser}
          prefs={prefs}
          onUpdatePref={updatePref}
          activeCount={badges.activeSurplus}
          pendingCount={badges.pendingRequests}
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
          onPosted={() => setLocalRefreshTick((t) => t + 1)}
          onNavigateSection={setSection}
        />
      );
    }
  } else if (currentUser.role === "agent") {
    portalContent = (
      <AgentDispatchPage
        view={effectiveSection === "completed" ? "completed" : "active"}
        currentUser={currentUser}
        lastSyncTick={combinedSyncTick}
        onNotify={pushToast}
        onOpenReceipt={setReceiptTarget}
      />
    );
  } else if (currentUser.role === "admin") {
    if (effectiveSection === "operations") {
      portalContent = (
        <AdminDispatchModerationPage
          prefs={prefs}
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
        />
      );
    } else if (effectiveSection === "users") {
      portalContent = (
        <AdminUsersPage
          currentUser={currentUser}
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
        />
      );
    } else if (effectiveSection === "finance") {
      portalContent = (
        <AdminFinancePage
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
        />
      );
    } else if (effectiveSection === "impact") {
      portalContent = (
        <AdminImpactPage
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
        />
      );
    } else {
      portalContent = (
        <AdminOverviewPage
          events={events}
          lastSyncTick={combinedSyncTick}
          onNotify={pushToast}
          onNavigateSection={setSection}
        />
      );
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F8F6] text-[#18181B]">
      {backendOffline && (
        <div className="no-print bg-[#B91C1C] text-white px-4 py-2 text-xs font-medium flex flex-wrap items-center justify-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Backend unreachable on port 8000 — start uvicorn in backend/.
          </span>
          <button
            type="button"
            onClick={() => {
              verifySession();
              reconnectNow();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white text-[#B91C1C] font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      <PortalHeader
        currentUser={currentUser}
        navItems={navItems}
        activeSection={effectiveSection}
        onSelectSection={setSection}
        isConnected={isConnected}
        onReconnectWs={reconnectNow}
        unreadCount={unreadCount}
        onOpenActivity={() => {
          setActivityOpen(true);
          clearUnread();
        }}
        onLogout={handleLogout}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-6">
        {portalContent}
      </main>

      <ActivityDrawer
        isOpen={activityOpen}
        events={events}
        onClose={() => setActivityOpen(false)}
      />

      <ReceiptModal
        requestItem={receiptTarget}
        onClose={() => setReceiptTarget(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
