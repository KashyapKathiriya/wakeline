import type { Live as Data } from "@wakeline/shared";
import { useData } from "../api.ts";
import { Empty, Problem, Skeleton } from "../components/ui.tsx";
import { WorldMap } from "../components/WorldMap.tsx";
import { country } from "../format.ts";

const ago = (at: number) => {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`;
};

export function Live({ site, name }: { site: string; name: string }) {
  const { data, error, reload } = useData<Data>(`/api/sites/${site}/live`, 10_000);
  if (!data) return error ? <Problem message={error} retry={reload} /> : <Skeleton />;
  const max = Math.max(...data.minutes, 1);
  const total = data.minutes.reduce((a, b) => a + b, 0);
  return (
    <>
      {error && <Problem message={error} retry={reload} />}
      <div className="hero">
        <h1 className="headline" aria-live="polite">
          {data.visitors ? <><em>{data.visitors} {data.visitors === 1 ? "person is" : "people are"}</em> on {name} right now.</> : <>Nobody is on {name} right now.</>}
        </h1>
        <p className="live-note">Refreshes every 10 seconds</p>
      </div>
      <section className="block live-map" aria-label="Where people are now">
        <WorldMap values={data.countries.map((c) => ({ key: c.key, visitors: c.visitors }))} pulse={data.countries.map((c) => c.key)} />
        {data.countries.length > 0 && <ul>{data.countries.map((c) => <li key={c.key}>{country(c.key)}<b>{c.visitors}</b></li>)}</ul>}
      </section>
      <section className="block">
        <header><h2>The last half hour</h2><p>{total} page {total === 1 ? "view" : "views"}</p></header>
        <div className="minutes" role="img" aria-label={`${total} page views in the last 30 minutes`}>
          {data.minutes.map((n, i) => <i key={i} className={n ? "" : "none"} style={{ height: `${(n / max) * 100}%` }} title={`${n} views, ${29 - i} min ago`} />)}
          <span>30 minutes ago</span><span>now</span>
        </div>
      </section>
      <div className="columns">
        <section className="block">
          <header><h2>Being read now</h2></header>
          {data.pages.length ? <ul className="plain">{data.pages.map((r) => <li key={r.key}><span className="mono">{r.key}</span><b>{r.visitors}</b></li>)}</ul> : <p className="hint">Nobody right now.</p>}
        </section>
        <section className="block">
          <header><h2>Latest views</h2></header>
          {data.recent.length ? (
            <ul className="plain feed">
              {data.recent.map((h) => (
                <li key={`${h.at}${h.path}`}><span className="mono">{h.path}</span><small>{[h.source, h.country && country(h.country), h.device].filter(Boolean).join(", ")}</small><time>{ago(h.at)}</time></li>
              ))}
            </ul>
          ) : <Empty title="Quiet for half an hour" />}
        </section>
      </div>
    </>
  );
}
