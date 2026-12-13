// Who is logged in. The login token is in an httpOnly cookie that scripts
// can't read (ADR 0005), so the app asks the API instead: GET /api/auth/me.
// Every component using useSession() shares one answer.
import { useEffect, useState } from "react";
import { apiFetch } from "./api";

// undefined = not checked yet, null = logged out, object = the Admin.
let current;
const listeners = new Set();

function publish(admin) {
  current = admin;
  listeners.forEach((listener) => listener(admin));
}

window.addEventListener("session-expired", () => publish(null));

export async function loadSession() {
  try {
    const res = await apiFetch("/api/auth/me");
    publish(res.ok ? (await res.json()).admin : null);
  } catch {
    publish(null);
  }
  return current;
}

export async function logout() {
  await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  publish(null);
}

// { admin, loading }. admin has id, role, departmentId and status.
export function useSession() {
  const [admin, setAdmin] = useState(current);
  useEffect(() => {
    listeners.add(setAdmin);
    if (current === undefined) loadSession();
    else setAdmin(current);
    return () => listeners.delete(setAdmin);
  }, []);
  return { admin: admin ?? null, loading: admin === undefined };
}
