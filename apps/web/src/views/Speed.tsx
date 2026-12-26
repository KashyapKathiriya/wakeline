import { VITALS, type Range, type Speed as Data, type Vital } from "@wakeline/shared";
import { useData } from "../api.ts";
import { Empty, Problem, Skeleton } from "../components/ui.tsx";
import { num, share, vital } from "../format.ts";

const rate = (key: Vital, value: number) => (value <= VITALS[key].good ? "good" : value <= VITALS[key].poor ? "fair" : "poor");
const WORD = { good: "Good", fair: "Needs work", poor: "Poor" } as const;
const ICON = { good: "✓", fair: "!", poor: "✕" } as const;
const keys = Object.keys(VITALS) as Vital[];

export function Speed({ site, range }: { site: string; range: Range }) {
  const { data, error, reload } = useData<Data>(`/api/sites/${site}/speed?range=${range}`);
  if (error) return <Problem message={error} retry={reload} />;
  if (!data) return <Skeleton />;
  if (!data.pages.length) return <section className="panel"><Empty title="No timings yet">Browsers report them as people visit.</Empty></section>;
  return (
    <>
      <p className="hint lead">What three out of four visits were as fast as, or faster (the 75th percentile){(range === "90d" || range === "12m") && ", over the last 30 days"}.</p>
      <div className="vitals">
        {keys.map((k) => {
          const v = data.overall[k];
          const rating = v.p75 === null ? null : rate(k, v.p75);
          const fair = v.samples - v.good - v.poor;
          return (
            <section className="panel vital" key={k}>
              <header><h2 title={VITALS[k].label}>{VITALS[k].short}</h2>{rating && <span className={`badge ${rating}`}><b aria-hidden="true">{ICON[rating]}</b>{WORD[rating]}</span>}</header>
              <strong>{vital(v.p75, k)}</strong>
              <small>{VITALS[k].label}</small>
              <div className="dist" role="img" aria-label={`${share(v.good, v.samples)} good, ${share(fair, v.samples)} need work, ${share(v.poor, v.samples)} poor`}>
                {v.good > 0 && <i className="good" style={{ flex: v.good }} />}
                {fair > 0 && <i className="fair" style={{ flex: fair }} />}
                {v.poor > 0 && <i className="poor" style={{ flex: v.poor }} />}
              </div>
              <small>{v.samples ? `${share(v.good, v.samples)} good of ${num(v.samples)}` : "No samples"}</small>
            </section>
          );
        })}
      </div>
      <section className="panel">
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
