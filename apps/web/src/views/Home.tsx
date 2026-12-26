import type { Overview, Range } from "@wakeline/shared";
import { useData } from "../api.ts";
import { Spark, Stacked } from "../components/Chart.tsx";
import { Delta, Empty, Problem, RangePicker, Skeleton } from "../components/ui.tsx";
import { num, time } from "../format.ts";
import { WHEN } from "../components/Headline.tsx";
import { href } from "../route.ts";
import { SiteForm } from "./Setup.tsx";

export function Home({ range, onRange, owner, onAdded }: { range: Range; onRange: (r: Range) => void; owner: boolean; onAdded: (id: string) => void }) {
  const { data, error, reload } = useData<Overview>(`/api/overview?range=${range}`, 60_000);
  const sum = (pick: (s: Overview["sites"][number]) => number) => data?.sites.reduce((n, s) => n + pick(s), 0) ?? 0;
  const here = sum((s) => s.live);

  const visitors = sum((s) => s.totals.visitors), before = sum((s) => s.previous);
  const change = before ? Math.round(((visitors - before) / before) * 100) : null;

  return (
    <>
      <div className="hero">
        <h1 className="headline">
          {!data || !data.sites.length ? "All sites" : visitors
            ? <><em>{num(visitors)} {visitors === 1 ? "visitor" : "visitors"}</em> across your {data.sites.length === 1 ? "site" : `${data.sites.length} sites`} {WHEN[range]}{change ? `, ${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} than before` : ""}.</>
            : <>No visitors {WHEN[range]} yet.</>}
        </h1>
        <RangePicker value={range} onChange={onRange} />
      </div>
      {data && data.sites.length > 0 && <p className="hint lead">{here ? `${here} ${here === 1 ? "person is" : "people are"} here now.` : "Nobody is here right now."}</p>}
      {error && <Problem message={error} retry={reload} />}
      {!data && !error && <Skeleton />}
      {data && data.sites.length > 0 && (
        <>
          <dl className="totals">
            <div><dt title="Counted once per day and per site">Visitors</dt><dd>{num(sum((s) => s.totals.visitors))}</dd><dd className="sub-figure"><Delta now={sum((s) => s.totals.visitors)} before={sum((s) => s.previous) || undefined} /></dd></div>
            <div><dt>Page views</dt><dd>{num(sum((s) => s.totals.views))}</dd></div>
            <div><dt>Events</dt><dd>{num(sum((s) => s.totals.events))}</dd></div>
            <div><dt>Visit time</dt><dd>{time(sum((s) => s.totals.visits) ? sum((s) => s.totals.duration) / sum((s) => s.totals.visits) : 0)}</dd></div>
          </dl>
          <section className="block combined">
            <header><h2>Visitors by site</h2></header>
            <Stacked labels={data.labels} series={data.sites.map((s) => ({ name: s.name, values: s.spark }))} />
          </section>
          <section className="block sites" aria-label="Sites">
            <div className="site-head" aria-hidden="true"><span>Site</span><span>Visitors over time</span><span>Visitors</span><span>Change</span><span>Views</span></div>
            <ul>
              {data.sites.map((s) => (
                <li key={s.id}>
                  <a href={href(`s/${s.id}`, new URLSearchParams({ range }))}>
                    <span className="name">{s.name}{s.live > 0 && <em className="pulse">{s.live} now</em>}<small>{s.domains[0]}</small></span>
                    <Spark values={s.spark} />
                    <span className="n"><i>Visitors </i>{num(s.totals.visitors)}</span>
                    <span><Delta now={s.totals.visitors} before={s.previous || undefined} /></span>
                    <span className="n"><i>Views </i>{num(s.totals.views)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {data?.sites.length === 0 && !owner && <section className="block"><Empty title="Nothing public here">Sign in to see your sites.</Empty></section>}
      {owner && data && (
        <details className="block add" open={data.sites.length === 0}>
          <summary>{data.sites.length ? "Add a site" : "Add your first site"}</summary>
          <SiteForm onSaved={(s) => onAdded(s.id)} />
        </details>
      )}
    </>
  );
}
