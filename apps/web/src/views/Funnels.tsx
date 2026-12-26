import type { Funnel, FunnelStep, Range, Stats } from "@wakeline/shared";
import { useState, type FormEvent } from "react";
import { request, useData } from "../api.ts";
import { Empty, Problem, RangePicker, Skeleton } from "../components/ui.tsx";
import { num, share } from "../format.ts";

const blank = (): FunnelStep => ({ type: "page", value: "" });

export function Funnels({ site, range, owner, onRange }: { site: string; range: Range; owner: boolean; onRange: (r: Range) => void }) {
  const { data, error, reload } = useData<Funnel[]>(`/api/sites/${site}/funnels?range=${range}`);
  const seen = useData<Stats>(owner ? `/api/sites/${site}/stats?range=30d` : null);
  const [steps, setSteps] = useState<FunnelStep[]>([blank(), blank()]);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const edit = (i: number, step: Partial<FunnelStep>) => setSteps(steps.map((s, j) => (i === j ? { ...s, ...step } : s)));

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await request(`/api/sites/${site}/funnels`, "POST", { name, steps });
      setName(""); setSteps([blank(), blank()]); setProblem(""); reload();
    } catch (err) { setProblem((err as Error).message); }
  }

  return (
    <>
      <div className="hero">
        <h1 className="headline">See how far visits get, and where people give up.</h1>
        <RangePicker value={range} onChange={onRange} />
      </div>
      {error && <Problem message={error} retry={reload} />}
      {!data && !error && <Skeleton />}
      {data?.length === 0 && (
        <section className="block"><Empty title="No funnels yet">
          A funnel counts how many visits reach each step in order, so you can see where people give up.
        </Empty></section>
      )}
      {data?.map((f) => {
        const first = f.counts[0] ?? 0;
        return (
          <section className="block funnel" key={f.id}>
            <header>
              <h2>{f.name}</h2>
              <span className="unit">{share(f.counts.at(-1) ?? 0, first)} finish{(range === "90d" || range === "12m") && ", last 30 days"}</span>
              {owner && <button type="button" className="quiet" onClick={async () => { await request(`/api/sites/${site}/funnels/${f.id}`, "DELETE"); reload(); }}>Delete</button>}
            </header>
            <ol tabIndex={0} aria-label={`Steps of ${f.name}`}>
              {f.steps.map((s, i) => {
                const height = (n: number) => (first ? (n / first) * 100 : 0);
                const now = height(f.counts[i]!), was = i ? height(f.counts[i - 1]!) : now;
                return (
                  <li key={i}>
                    <b>{num(f.counts[i]!)}</b>
                    <em>{i === 0 ? "started" : f.counts[i - 1] ? `${share(f.counts[i - 1]! - f.counts[i]!, f.counts[i - 1]!)} lost` : "–"}</em>
                    <span className="shape" aria-hidden="true"><i style={{ clipPath: `polygon(0 ${100 - was}%, 38% ${100 - now}%, 100% ${100 - now}%, 100% 100%, 0 100%)` }} /></span>
                    <span className="label"><span className="mono">{s.value}</span><small>{s.type}</small></span>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
      {owner && (
        <section className="block">
          <header><h2>New funnel</h2></header>
          <form onSubmit={save} className="stack">
            <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Finds a tool and uses it" maxLength={60} required /></label>
            {steps.map((s, i) => (
              <div className="step-row" key={i}>
                <span>{i + 1}</span>
                <select value={s.type} onChange={(e) => edit(i, { type: e.target.value as FunnelStep["type"], value: "" })} aria-label={`Step ${i + 1} type`}>
                  <option value="page">Visits page</option><option value="event">Does event</option>
                </select>
                <input value={s.value} onChange={(e) => edit(i, { value: e.target.value })} list={`seen-${s.type}`} placeholder={s.type === "page" ? "/tools" : "tool_run"} aria-label={`Step ${i + 1} value`} required />
                {steps.length > 2 && <button type="button" className="quiet" onClick={() => setSteps(steps.filter((_, j) => j !== i))} aria-label={`Remove step ${i + 1}`}>Remove</button>}
              </div>
            ))}
            {(["page", "event"] as const).map((k) => <datalist id={`seen-${k}`} key={k}>{seen.data?.dims[k].map((r) => <option key={r.key} value={r.key} />)}</datalist>)}
            {problem && <Problem message={problem} />}
            <div className="actions">
              {steps.length < 6 && <button type="button" onClick={() => setSteps([...steps, blank()])}>Add step</button>}
              <button type="submit" className="primary">Save funnel</button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
