// One place that knows how to call the backend.
//
// The browser calls the API on the SAME origin as the site: "/api/..." (ADR
// 0005). In development Vite forwards /api to the backend (vite.config.js);
// on Vercel a rewrite does it; on college servers nginx does. Same origin is
// what lets the login live in an httpOnly cookie that page scripts can't read.
// VITE_API_URL is only for unusual setups; leave it empty normally.
export const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

// Full URL for an API path, e.g. apiUrl("/api/thesis").
export const apiUrl = (path) => `${API_URL}${path}`;

// One refresh at a time, shared by every request that hit a 401 together.
let refreshing = null;
function refreshSession() {
  refreshing ||= fetch(apiUrl("/api/auth/refresh"), { method: "POST", credentials: "include" })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

// A 401 from these means "wrong password" or "session over", not "expired".
const NO_RETRY = ["/api/auth/login", "/api/auth/refresh", "/api/auth/logout"];

// fetch() against the backend. Same arguments as fetch, but takes a path.
// Sends the login cookie, and when the 15-minute access token has expired
// (401), refreshes it once and retries, so the Admin stays logged in.
export async function apiFetch(path, options = {}) {
  const send = () => fetch(apiUrl(path), { credentials: "include", ...options });
  const res = await send();
  if (res.status !== 401 || NO_RETRY.some((p) => path.startsWith(p))) return res;
  if (await refreshSession()) return send();
  // The session is over (logged out elsewhere, or deactivated). lib/session.js
  // listens for this and shows the app as logged out.
  window.dispatchEvent(new Event("session-expired"));
  return res;
}

// For pages that still count over every thesis in the browser (charts,
// per-department counts). The API pages its lists; this asks for the
// largest page. Those counts should move to the server later.
export const ALL = "limit=100";
