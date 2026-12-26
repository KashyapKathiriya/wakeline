import { VITALS, type Range, type Speed as Data, type Vital } from "@wakeline/shared";
import { useData } from "../api.ts";
import { Empty, Problem, RangePicker, Skeleton } from "../components/ui.tsx";
import { num, share, vital } from "../format.ts";

const rate = (key: Vital, value: number) => (value <= VITALS[key].good ? "good" : value <= VITALS[key].poor ? "fair" : "poor");
const WORD = { good: "Good", fair: "Needs work", poor: "Poor" } as const;
const ICON = { good: "✓", fair: "!", poor: "✕" } as const;
const keys = Object.keys(VITALS) as Vital[];
/** Where a value sits on a gauge of three equal thirds: good, needs work, poor. */
const position = (key: Vital, value: number) => {
  const { good, poor } = VITALS[key];
  const at = value <= good ? value / good : value <= poor ? 1 + (value - good) / (poor - good) : 2 + Math.min((value - poor) / poor, 1);
  return Math.min(Math.max(at / 3, 0.01), 0.99);
};

export function Speed({ site, range, onRange }: { site: string; range: Range; onRange: (r: Range) => void }) {
  const { data, error, reload } = useData<Data>(`/api/sites/${site}/speed?range=${range}`);
  if (error) return <Problem message={error} retry={reload} />;
  if (!data) return <Skeleton />;
  const rated = keys.filter((k) => data.overall[k].p75 !== null);
  const slow = rated.filter((k) => rate(k, data.overall[k].p75!) !== "good");
  const picker = <RangePicker value={range} onChange={onRange} />;
  if (!data.pages.length) return <><div className="hero"><h1 className="headline">How fast it feels.</h1>{picker}</div><section className="block"><Empty title="No timings yet">Browsers report them as people visit.</Empty></section></>;
  return (
    <>
      <div className="hero">
        <h1 className="headline">{slow.length
          ? <><em>{rated.length - slow.length} of {rated.length}</em> speed measures are good. Look at {slow.map((k) => VITALS[k].short).join(" and ")}.</>
          : <>All <em>{rated.length} speed measures</em> are good.</>}</h1>
        {picker}
      </div>
      <p className="hint lead">What three out of four visits were as fast as, or faster (the 75th percentile){(range === "90d" || range === "12m") && ", over the last 30 days"}.</p>
      <div className="vitals">
        {keys.map((k) => {
          const v = data.overall[k];
          const rating = v.p75 === null ? null : rate(k, v.p75);
          const fair = v.samples - v.good - v.poor;
          return (
            <section className="vital" key={k}>
              <header><h2 title={VITALS[k].label}>{VITALS[k].short}</h2><small>{VITALS[k].label}</small></header>
              <strong>{vital(v.p75, k)}</strong>
              {rating && <span className={`badge ${rating}`}><b aria-hidden="true">{ICON[rating]}</b>{WORD[rating]}</span>}
              {v.p75 !== null && (
                <div className="gauge" aria-hidden="true">
                  <i className="good" /><i className="fair" /><i className="poor" />
                  <b style={{ left: `${position(k, v.p75) * 100}%` }} />
                </div>
              )}
              <small>{v.samples ? `${share(v.good, v.samples)} good, ${share(fair, v.samples)} fair, ${share(v.poor, v.samples)} poor of ${num(v.samples)}` : "No samples"}</small>
            </section>
          );
        })}
      </div>
      <section className="block">
        <header><h2>By page</h2></header>
        <div className="scroll-x" tabIndex={0} role="region" aria-label="Speed by page">
          <table>
            <thead><tr><th scope="col">Page</th>{keys.map((k) => <th scope="col" key={k} title={VITALS[k].label}>{VITALS[k].short}</th>)}<th scope="col">Samples</th></tr></thead>
            <tbody>
              {data.pages.map((p) => (
                <tr key={p.path}>
                  <th scope="row" className="mono">{p.path}</th>
                  {keys.map((k) => {
                    const r = p[k] === null ? null : rate(k, p[k]!);
                    return <td key={k} className={r ?? ""}>{r && r !== "good" && <b title={WORD[r]} aria-label={WORD[r]}>{ICON[r]}</b>}{vital(p[k], k)}</td>;
                  })}
                  <td>{num(p.samples)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
