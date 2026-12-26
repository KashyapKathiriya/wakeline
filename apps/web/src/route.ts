// Hash routing, so the dashboard runs on any static host without rewrite rules.
import { useSyncExternalStore } from "react";

export const TABS = ["overview", "journeys", "funnels", "speed", "live", "setup"] as const;
export type Tab = (typeof TABS)[number];

const subscribe = (done: () => void) => {
  addEventListener("hashchange", done);
  return () => removeEventListener("hashchange", done);
};

export function useRoute() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const [first, id, tab] = path.split("/");
  return {
    view: first === "s" && id ? ("site" as const) : first === "signin" ? ("signin" as const) : ("home" as const),
    site: id ?? "",
    tab: (TABS as readonly string[]).includes(tab ?? "") ? (tab as Tab) : "overview",
    params: new URLSearchParams(query),
  };
}

export function href(path: string, params?: URLSearchParams) {
  const q = params?.toString();
  return `#/${path}${q ? `?${q}` : ""}`;
}
