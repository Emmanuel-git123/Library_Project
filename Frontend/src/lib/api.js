// One place that knows where the backend lives.
// Set VITE_API_URL in Frontend/.env (see .env.example). Vite bakes it into
// the bundle at build time, so changing it needs a rebuild.
// In production VITE_API_URL is "/": the API is then same-origin, because
// Frontend/vercel.json rewrites /api/* to the Render service.
export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8081").replace(/\/+$/, "");

// Full URL for an API path, e.g. apiUrl("/api/thesis").
export const apiUrl = (path) => `${API_URL}${path}`;

// fetch() against the backend. Same arguments as fetch, but takes a path.
export const apiFetch = (path, options) => fetch(apiUrl(path), options);
