export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "ecoconnect_token";
const USER_STORAGE_KEY = "ecoconnect_user";

export function getStoredToken() {
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser() {
  try {
    const raw = window.sessionStorage.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(token, user) {
  window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  window.sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function clearSession() {
  window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  window.sessionStorage.removeItem(USER_STORAGE_KEY);
}

export function getWebSocketBaseUrl() {
  return `${API_BASE_URL.replace(/^http/i, "ws")}/ws/live`;
}

export function getWebSocketUrl() {
  const base = getWebSocketBaseUrl();
  const token = getStoredToken();
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}

function extractErrorMessage(payload, fallbackStatus) {
  if (!payload) {
    return `Request failed with status ${fallbackStatus}`;
  }
  if (typeof payload.detail === "string") {
    return payload.detail;
  }
  if (Array.isArray(payload.detail) && payload.detail.length > 0) {
    return payload.detail
      .map((item) => {
        const loc = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : "";
        return loc ? `${loc}: ${item.msg}` : item.msg;
      })
      .join(" | ");
  }
  if (typeof payload.message === "string") {
    return payload.message;
  }
  return `Request failed with status ${fallbackStatus}`;
}

export async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error(
      `Cannot reach EcoConnect backend at ${API_BASE_URL}. Start uvicorn on port 8000.`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const err = new Error(extractErrorMessage(data, response.status));
    err.status = response.status;
    throw err;
  }

  return data;
}

export async function checkHealth() {
  return request("/api/health", { method: "GET" });
}

export async function demoLogin(role) {
  const data = await request("/api/auth/demo-login", {
    method: "POST",
    body: JSON.stringify({ role }),
  });
  saveSession(data.access_token, data.user);
  return data;
}

export async function loginUser(email, password, expectedRole = null) {
  const body = { email, password };
  if (expectedRole) {
    body.expected_role = expectedRole;
  }
  const data = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
  });
  saveSession(data.access_token, data.user);
  return data;
}

export async function registerUser(payload) {
  const data = await request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  saveSession(data.access_token, data.user);
  return data;
}

export async function fetchCurrentUser() {
  const user = await request("/api/auth/me", { method: "GET" });
  const token = getStoredToken();
  if (token && user) {
    saveSession(token, user);
  }
  return user;
}

export async function fetchListings(params = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  });
  const queryString = searchParams.toString();
  return request(`/api/listings${queryString ? `?${queryString}` : ""}`, {
    method: "GET",
  });
}

export async function createListing(payload) {
  return request("/api/listings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteListing(id) {
  return request(`/api/listings/${id}`, {
    method: "DELETE",
  });
}

export async function fetchClusters(params = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  });
  const queryString = searchParams.toString();
  return request(
    `/api/listings/clusters${queryString ? `?${queryString}` : ""}`,
    { method: "GET" }
  );
}

export async function claimCluster(payload) {
  return request("/api/listings/clusters/claim", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchQuickTemplates() {
  return request("/api/listings/quick-templates", { method: "GET" });
}

export async function fetchRequests(status) {
  const query =
    status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
  return request(`/api/requests${query}`, { method: "GET" });
}

export async function createRequest(payload) {
  return request("/api/requests", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateRequestStatus(id, status, extra = {}) {
  return request(`/api/requests/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status, ...extra }),
  });
}

export async function assignRequestAgent(requestId, agentId) {
  return request(`/api/requests/${requestId}/assign`, {
    method: "PATCH",
    body: JSON.stringify({ agent_id: agentId }),
  });
}

export async function rateRequest(id, rating, feedback) {
  return request(`/api/requests/${id}/rate`, {
    method: "POST",
    body: JSON.stringify({ rating, feedback }),
  });
}

export async function fetchAdminOverview() {
  return request("/api/analytics/overview", { method: "GET" });
}

export async function fetchImpactAnalytics() {
  return request("/api/analytics/impact", { method: "GET" });
}

export async function fetchFinanceAnalytics() {
  return request("/api/analytics/finance", { method: "GET" });
}

export async function fetchMyWallet() {
  return request("/api/analytics/my-wallet", { method: "GET" });
}

export async function fetchAdminUsers(role) {
  const query =
    role && role !== "all" ? `?role=${encodeURIComponent(role)}` : "";
  return request(`/api/admin/users${query}`, { method: "GET" });
}

export async function createAdminUser(payload) {
  return request("/api/admin/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function moderateAdminUser(userId, payload) {
  return request(`/api/admin/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchActivityFeed() {
  const items = await request("/api/analytics/activity", { method: "GET" });
  return (items || []).map((item) => ({
    id: item.id,
    type: item.type || item.event_type,
    summary: item.summary,
    material_type: item.material_type ?? null,
    quantity_kg: item.quantity_kg ?? null,
    timestamp: item.timestamp || item.created_at,
  }));
}

export async function downloadCsvReport() {
  const token = getStoredToken();
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/api/analytics/export-csv`, {
      method: "GET",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new Error(`Cannot reach EcoConnect backend at ${API_BASE_URL}.`);
  }

  if (!response.ok) {
    throw new Error(`CSV export failed (status ${response.status}).`);
  }

  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = "ecoconnect_impact_report.csv";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(objectUrl);
}
