import { FILTERS, type FilterKey, type Filters, type Range, type Stats, type Totals } from "@wakeline/shared";
import { useState, type FormEvent } from "react";
import { request, useData } from "../api.ts";
import { Chart } from "../components/Chart.tsx";
import { DIM_LABEL, List } from "../components/List.tsx";
import { Delta, Empty, Problem, Skeleton } from "../components/ui.tsx";
import { country, day, num, share, time } from "../format.ts";

type Metric = "visitors" | "visits" | "views" | "bounce" | "time";
const bounce = (t: Totals) => (t.visits ? Math.round((t.bounces / t.visits) * 100) : 0);
const average = (t: Totals) => (t.visits ? t.duration / t.visits : 0);
const METRICS: { id: Metric; label: string; value: (t: Totals) => number; show: (t: Totals) => string; help: string }[] = [
  { id: "visitors", label: "Visitors", value: (t) => t.visitors, show: (t) => num(t.visitors), help: "Counted once per day. Someone who comes on three days counts three times, because nothing links their days together." },
  { id: "visits", label: "Visits", value: (t) => t.visits, show: (t) => num(t.visits), help: "A visit ends after 30 idle minutes." },
  { id: "views", label: "Page views", value: (t) => t.views, show: (t) => num(t.views), help: "Every page shown, reloads included." },
  { id: "bounce", label: "Bounce rate", value: bounce, show: (t) => `${bounce(t)}%`, help: "Visits with one page view and no event." },
  { id: "time", label: "Visit time", value: average, show: (t) => time(average(t)), help: "Average time the page was actually on screen, per visit." },
];

interface Props {
  site: string; range: Range; filters: Filters; owner: boolean;
  onFilter: (key: FilterKey, value: string | undefined) => void;
}

export function Overview({ site, range, filters, owner, onFilter }: Props) {
  const [metric, setMetric] = useState<Metric>("visitors");
  const query = new URLSearchParams({ range, ...filters }).toString();
  const { data, error, loading, reload } = useData<Stats>(`/api/sites/${site}/stats?${query}`, 60_000);
  const [adding, setAdding] = useState(false);
  const chips = FILTERS.filter((f) => filters[f] !== undefined);

  if (!data) return error ? <Problem message={error} retry={reload} /> : <><Skeleton height={96} /><Skeleton height={300} /></>;
  const chosen = METRICS.find((m) => m.id === metric)!;

  async function addNote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    await request(`/api/sites/${site}/notes`, "POST", { day: form.get("day"), text: form.get("text") });
    setAdding(false);
    reload();
  }

  return (
    <div className={loading ? "stale" : ""}>
      {error && <Problem message={error} retry={reload} />}
      {chips.length > 0 && (
        <div className="chips">
          {chips.map((f) => (
            <button key={f} type="button" onClick={() => onFilter(f, undefined)} aria-label={`Remove filter ${DIM_LABEL[f]} ${filters[f]}`}>
              <span>{DIM_LABEL[f].replace(/s$/, "")}</span>{f === "country" ? country(filters[f]!) : filters[f]}<b aria-hidden="true">×</b>
            </button>
          ))}
          {data.clamped && <p className="hint">Filters reach back 30 days, which is as long as single views are kept.</p>}
        </div>
      )}

      <section className="panel trend">
        <div className="metrics" role="group" aria-label="Chart metric">
          {METRICS.map((m) => (
            <button key={m.id} type="button" aria-pressed={m.id === metric} onClick={() => setMetric(m.id)} title={m.help}>
              <span>{m.label}</span>
              <strong>{m.show(data.totals)}</strong>
              <Delta now={m.value(data.totals)} before={data.previous ? m.value(data.previous) : undefined} lowerIsBetter={m.id === "bounce"} />
            </button>
          ))}
        </div>
        <Chart points={data.series} values={data.series.map(chosen.value)} previous={metric === "visitors" ? data.previousSeries : null}
          label={chosen.label} isTime={metric === "time"} notes={data.notes} />
        <footer>
          <p>{chosen.help} Days are in UTC.</p>
          {owner && !adding && <button type="button" className="quiet" onClick={() => setAdding(true)}>Mark a date</button>}
          {adding && (
            <form onSubmit={addNote} className="inline">
              <input type="date" name="day" defaultValue={data.to} aria-label="Date" required />
              <input name="text" placeholder="Shipped the new home page" aria-label="Note" maxLength={100} required autoFocus />
              <button type="submit" className="primary">Add</button>
              <button type="button" className="quiet" onClick={() => setAdding(false)}>Cancel</button>
            </form>
          )}
        </footer>
        {data.notes.length > 0 && (
          <ul className="notes">
            {data.notes.map((n) => (
              <li key={n.id}><b aria-hidden="true">◆</b><time>{day(n.day)}</time>{n.text}
                {owner && <button type="button" className="quiet" aria-label={`Delete note ${n.text}`} onClick={async () => { await request(`/api/sites/${site}/notes/${n.id}`, "DELETE"); reload(); }}>Delete</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.insights.length > 0 && (
        <ul className="insights" aria-label="What changed">
          {data.insights.map((i) => <li key={i.text} className={i.kind}><b aria-hidden="true">{{ up: "↗", down: "↘", new: "+", warn: "!" }[i.kind]}</b>{i.text}</li>)}
        </ul>
      )}

      {data.totals.views === 0 && chips.length === 0 ? (
        <section className="panel"><Empty title="No visits in this range">Once the script is on the site, the first visit appears here within seconds. The Setup tab has the snippet.</Empty></section>
      ) : (
        <div className="grid-2">
          <List tabs={["page", "entry", "exit"]} dims={data.dims} filters={filters} onFilter={onFilter} />
          <List tabs={["source", "campaign"]} dims={data.dims} filters={filters} onFilter={onFilter} />
          <List tabs={["country"]} dims={data.dims} filters={filters} onFilter={onFilter} />
          <List tabs={["device", "browser", "os"]} dims={data.dims} filters={filters} onFilter={onFilter} />
          <List tabs={["event", "outbound"]} dims={data.dims} filters={filters} onFilter={onFilter} />
          <section className="panel reading">
            <header><h2>Pages per visit</h2></header>
            <strong>{data.totals.visits ? (data.totals.views / data.totals.visits).toFixed(1) : "0"}</strong>
            <p>{num(data.totals.events)} events, and {share(data.totals.visits - data.totals.bounces, data.totals.visits)} of visits went past the first page or did something on it.</p>
          </section>
        </div>
      )}
    </div>
  );
}
