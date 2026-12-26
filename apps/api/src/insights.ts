import type { Insight, Row, Totals } from "@wakeline/shared";

const percent = (now: number, before: number) => Math.round(((now - before) / before) * 100);

/** Plain rules, no model. Each one needs enough volume that a change means something. */
export function insights(totals: Totals, previous: Totals | null, sources: Row[], before: Row[], pages: Row[], pagesBefore: Row[]): Insight[] {
  const out: Insight[] = [];
  if (!previous) return out;
  if (previous.visitors >= 10) {
    const change = percent(totals.visitors, previous.visitors);
    if (Math.abs(change) >= 20) {
      out.push({ kind: change > 0 ? "up" : "down", text: `Visitors are ${change > 0 ? "up" : "down"} ${Math.abs(change)}% on the period before.` });
    }
    const was = new Map(before.map((r) => [r.key, r.visitors]));
    const fresh = sources.find((r) => r.visitors >= 3 && !was.has(r.key));
    if (fresh) out.push({ kind: "new", text: `${fresh.key} is a new source, with ${fresh.visitors} visitors.` });
    const mover = (rows: Row[], old: Row[]) => {
      const map = new Map(old.map((r) => [r.key, r.visitors]));
      return rows.map((r) => ({ key: r.key, now: r.visitors, was: map.get(r.key) ?? 0 }))
        .filter((r) => r.was >= 5 && Math.abs(r.now - r.was) >= 5 && Math.abs(percent(r.now, r.was)) >= 40)
        .sort((a, b) => Math.abs(b.now - b.was) - Math.abs(a.now - a.was))[0];
    };
    const source = mover(sources, before);
    if (source) out.push({ kind: source.now > source.was ? "up" : "down", text: `Visitors from ${source.key} went from ${source.was} to ${source.now}.` });
    const page = mover(pages, pagesBefore);
    if (page) out.push({ kind: page.now > page.was ? "up" : "down", text: `${page.key === "/" ? "The home page" : page.key} went from ${page.was} to ${page.now} visitors.` });
  }
  if (totals.visits >= 20 && totals.bounces / totals.visits > 0.7) {
    out.push({ kind: "warn", text: `${Math.round((totals.bounces / totals.visits) * 100)}% of visits saw one page and did nothing else.` });
  }
  return out.slice(0, 4);
}
