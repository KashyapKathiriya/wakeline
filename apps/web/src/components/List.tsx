import type { Dim, Filters, FilterKey, Row } from "@wakeline/shared";
import { FILTERS } from "@wakeline/shared";
import { useState } from "react";
import { country, num, share } from "../format.ts";

export const DIM_LABEL: Record<Dim, string> = {
  page: "Pages", entry: "Entry pages", exit: "Exit pages", source: "Sources", campaign: "Campaigns", country: "Countries",
  device: "Devices", browser: "Browsers", os: "Systems", event: "Events", outbound: "Outbound links",
};
const EMPTY: Partial<Record<Dim, string>> = {
  source: "No referrers yet. Direct visits have none.",
  campaign: "Add ?utm_campaign=name to a link you share to see it here.",
  country: "The collector learns the country from Cloudflare, so it is blank when run locally.",
  event: "Call wakeline('tool_run') on your site to count an action.",
  outbound: "Clicks on links to other sites show up here.",
};

interface Props { tabs: Dim[]; dims: Record<Dim, Row[]>; filters: Filters; onFilter: (key: FilterKey, value: string) => void; }

export function List({ tabs, dims, filters, onFilter }: Props) {
  const [tab, setTab] = useState(tabs[0]!);
  const [all, setAll] = useState(false);
  const rows = dims[tab];
  const byViews = tab === "page" || tab === "event" || tab === "outbound";
  const value = (r: Row) => (byViews ? r.views : r.visitors);
  const sorted = [...rows].sort((a, b) => value(b) - value(a));
  const max = Math.max(...rows.map(value), 1);
  const total = rows.reduce((n, r) => n + value(r), 0);
  // Entry and exit pages are pages, so choosing one filters by page.
  const filter = (tab === "entry" || tab === "exit" ? "page" : tab) as FilterKey;
  const canFilter = (FILTERS as readonly string[]).includes(filter);
  const name = (key: string) => (tab === "country" ? country(key) : key);

  return (
    <section className="block list">
      <header>
        {tabs.length > 1 ? (
          <div className="tabs" role="group" aria-label="Show">
            {tabs.map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => { setTab(t); setAll(false); }}>{DIM_LABEL[t]}</button>)}
          </div>
        ) : <h2>{DIM_LABEL[tab]}</h2>}
        <span className="unit">{tab === "page" ? "Views" : tab === "event" ? "Times" : tab === "outbound" ? "Clicks" : "Visitors"}</span>
      </header>
      {rows.length === 0 ? <p className="hint">{EMPTY[tab] ?? "Nothing in this range yet."}</p> : (
        <ol>
          {sorted.slice(0, all ? 50 : 7).map((r) => {
            const inner = (
              <>
                <i style={{ width: `${(value(r) / max) * 100}%` }} />
                <span className={tab === "page" || tab === "entry" || tab === "exit" || tab === "event" ? "key mono" : "key"}>{name(r.key)}</span>
                <span className="pct">{share(value(r), total)}</span>
                <span className="n">{num(value(r))}</span>
              </>
            );
            return (
              <li key={r.key}>
                {canFilter && filters[filter] !== r.key
                  ? <button type="button" onClick={() => onFilter(filter, r.key)} title={`Show only ${name(r.key)}`}>{inner}</button>
                  : <div>{inner}</div>}
              </li>
            );
          })}
        </ol>
      )}
      {rows.length > 7 && <button type="button" className="quiet more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
    </section>
  );
}
