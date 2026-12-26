const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en");
export const num = (n: number) => (n >= 10_000 ? compact.format(n) : full.format(n));

export function time(ms: number) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");

export function day(at: string, long = false) {
  if (at.includes("T")) return at.slice(11);
  return new Date(at + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(long && { weekday: "short" }), timeZone: "UTC" });
}

const regions = new Intl.DisplayNames(["en"], { type: "region" });
export const country = (code: string) => { try { return regions.of(code) ?? code; } catch { return code; } };
export const vital = (value: number | null, key: string) =>
  value === null ? "–" : key === "cls" ? (value / 1000).toFixed(2) : value >= 1000 ? `${(value / 1000).toFixed(1)} s` : `${value} ms`;
