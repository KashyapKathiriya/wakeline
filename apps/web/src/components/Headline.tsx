import type { Filters, Range, Stats } from "@wakeline/shared";
import { country, num } from "../format.ts";

export const WHEN: Record<Range, string> = { today: "today", "7d": "in the last 7 days", "30d": "in the last 30 days", "90d": "in the last 90 days", "12m": "in the last 12 months" };
const BEFORE: Record<Range, string> = { today: "yesterday", "7d": "the week before", "30d": "the 30 days before", "90d": "the 90 days before", "12m": "the year before" };

/** The numbers as a sentence, so that nobody has to work out what they mean. */
export function Headline({ name, data, filters }: { name: string; data: Stats; filters: Filters }) {
  const n = data.totals.visitors;
  const only = [filters.country && `from ${country(filters.country)}`, filters.source && `from ${filters.source}`, filters.page && `who saw ${filters.page}`,
    filters.campaign && `from the ${filters.campaign} campaign`, filters.device && `on ${filters.device.toLowerCase()}`,
    filters.browser && `using ${filters.browser}`, filters.os && `on ${filters.os}`].filter(Boolean).join(", ");
  const before = data.previous?.visitors;
  const change = before ? Math.round(((n - before) / before) * 100) : null;
  const sources = [...data.dims.source].sort((a, b) => b.visitors - a.visitors).slice(0, 2);
  const places = [...data.dims.country].sort((a, b) => b.visitors - a.visitors);

  if (!n) return <h1 className="headline">Nobody {only} visited {name} {WHEN[data.range]} yet.</h1>;
  return (
    <h1 className="headline">
      <em>{num(n)} {n === 1 ? "visitor" : "visitors"}</em> {only} came to {name} {WHEN[data.range]}
      {change === null ? "" : change === 0 ? `, the same as ${BEFORE[data.range]}` : `, ${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} than ${BEFORE[data.range]}`}.
      {!filters.source && sources.length > 0 && <> Most who followed a link came from <em>{sources[0]!.key}</em>{sources[1] && <> and <em>{sources[1].key}</em></>}.</>}
      {!filters.country && !filters.source && sources.length === 0 && places[0] && <> Most are in <em>{country(places[0].key)}</em>.</>}
    </h1>
  );
}
