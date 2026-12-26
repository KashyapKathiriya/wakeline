import type { Row, Stats } from "@wakeline/shared";
import { useState } from "react";
import { slots } from "../colors.ts";
import { country, day, num, share } from "../format.ts";
import { Stacked } from "./Chart.tsx";
import { Delta } from "./ui.tsx";
import { WorldMap } from "./WorldMap.tsx";

interface Props { data: Stats; chosen: string | undefined; onPick: (code: string | undefined) => void; }

/** Where visitors are: the map, the ranking, and how the mix changed day by day. */
export function Countries({ data, chosen, onPick }: Props) {
  const [lit, setLit] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [by, setBy] = useState<"country" | "source">("country");
  const rows = [...data.dims.country].sort((a, b) => b.visitors - a.visitors);
  const total = rows.reduce((n, r) => n + r.visitors, 0);
  const max = rows[0]?.visitors ?? 1;
  const before = (r: Row) => data.before?.country.find((b) => b.key === r.key)?.visitors;

  const split = data.split[by];
  const given = slots(by, split.map((s) => s.key));
  const series = split.map((s, i) => ({ name: by === "country" ? country(s.key) : s.key, values: s.values, slot: given[i]! }));
  const rest = data.series.map((p, i) => Math.max(0, p.visitors - split.reduce((n, s) => n + s.values[i]!, 0)));
  if (rest.some(Boolean)) series.push({ name: by === "country" ? "Other countries" : "Direct and others", values: rest, slot: 0 });

  return (
    <>
      <section className="block" aria-labelledby="where">
        <header><h2 id="where">Where they are</h2><p>{rows.length ? `${rows.length} ${rows.length === 1 ? "country" : "countries"}. Choose one to see only its visitors.` : ""}</p></header>
        <div className="where">
          <WorldMap values={rows} lit={lit ?? chosen} onPick={(c) => onPick(c === chosen ? undefined : c)} />
          {rows.length ? (
            <div>
              <ol className="ranks">
                {rows.slice(0, all ? 50 : 8).map((r) => (
                  <li key={r.key}>
                    <button type="button" aria-pressed={r.key === chosen} onClick={() => onPick(r.key === chosen ? undefined : r.key)}
                      onPointerEnter={() => setLit(r.key)} onPointerLeave={() => setLit(null)} onFocus={() => setLit(r.key)} onBlur={() => setLit(null)}>
                      <span className="key">{country(r.key)}</span>
                      <b>{num(r.visitors)}</b>
                      <span className="pct">{share(r.visitors, total)}</span>
                      {data.before && (before(r) ? <Delta now={r.visitors} before={before(r)} /> : <span className="delta">new</span>)}
                      <i style={{ width: `${(r.visitors / max) * 100}%` }} />
                    </button>
                  </li>
                ))}
              </ol>
              {rows.length > 8 && <button type="button" className="quiet more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
            </div>
          ) : <p className="hint">The collector learns the country from Cloudflare, so it is blank when run locally.</p>}
        </div>
      </section>

      {split.length > 0 && data.series.length > 1 && (
        <section className="block combined" aria-labelledby="mix">
          <header>
            <h2 id="mix">Who makes up each day</h2>
            <div className="segmented" role="group" aria-label="Split visitors by">
              {(["country", "source"] as const).map((k) => <button key={k} type="button" aria-pressed={k === by} onClick={() => setBy(k)}>{k === "country" ? "By country" : "By source"}</button>)}
            </div>
          </header>
          <Stacked labels={data.series.map((p) => p.at)} series={series} by={by} />
          <p className="hint">From {day(data.from)} to {day(data.to)}.</p>
        </section>
      )}
    </>
  );
}
