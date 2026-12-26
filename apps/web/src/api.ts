import { useCallback, useEffect, useState } from "react";

export const API = (import.meta.env.VITE_API_URL || "http://localhost:8787").replace(/\/$/, "");
const KEY = "wakeline.token";

export const session = {
  get token() { return localStorage.getItem(KEY) ?? ""; },
  set(token: string) { if (token) localStorage.setItem(KEY, token); else localStorage.removeItem(KEY); },
};

export async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API + path, {
      method,
      headers: { ...(session.token && { authorization: `Bearer ${session.token}` }), ...(body !== undefined && { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("The collector did not answer. Check your connection and its address.");
  }
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `Request failed (${res.status}).`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Fetches, keeps the last answer on screen while the next one loads, and can poll a visible tab. */
export function useData<T>(path: string | null, pollMs = 0) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path: "" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let stale = false;
    request<T>(path).then(
      (data) => !stale && setState({ path, data }),
      (e: Error) => !stale && setState((s) => ({ path, data: s.path === path ? s.data : undefined, error: e.message })),
    );
    return () => { stale = true; };
  }, [path, tick]);
  useEffect(() => {
    if (!pollMs) return;
    const timer = setInterval(() => document.visibilityState === "visible" && setTick((t) => t + 1), pollMs);
    return () => clearInterval(timer);
  }, [pollMs]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: state.data, error: state.error, loading: !!path && state.path !== path, reload };
}
