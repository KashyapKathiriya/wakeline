import type { Journeys as Data, Range } from "@wakeline/shared";
import { useState } from "react";
import { useData } from "../api.ts";
import { useWidth } from "../components/Chart.tsx";
import { Empty, Problem, RangePicker, Skeleton } from "../components/ui.tsx";
import { num, share } from "../format.ts";
import { WHEN } from "../components/Headline.tsx";

const NODE = 8, GAP = 26, HEIGHT = 520, HEAD = 34;

/** Columns are steps within a visit; ribbons are how many visits went from one page to the next. */
function layout(data: Data, width: number) {
  const columnWidth = data.steps.length > 1 ? (width - 190) / (data.steps.length - 1) : 0;
  const tallest = Math.max(...data.steps.map((c) => c.reduce((n, x) => n + x.count, 0)));
  const most = Math.max(...data.steps.map((c) => c.length));
  const unit = (HEIGHT - HEAD - GAP * most) / tallest;
  const nodes = data.steps.map((column, step) => {
    let y = HEAD;
    return column.map((n) => {
      const node = { ...n, step: step + 1, x: step * columnWidth, y: y + 16, h: Math.max(n.count * unit, 3), out: 0, in: 0 };
      y = node.y + node.h + GAP - 16;
      return node;
    });
  });
  const find = (step: number, key: string) => nodes[step - 1]?.find((n) => n.key === key);
  const order = (step: number, key: string | null) => (key === null ? 99 : nodes[step - 1]?.findIndex((n) => n.key === key) ?? 98);
  const ribbons = [...data.links]
    .sort((a, b) => a.step - b.step || order(a.step, a.from) - order(b.step, b.from) || order(a.step + 1, a.to) - order(b.step + 1, b.to))
    .flatMap((link) => {
      const from = find(link.step, link.from);
      const to = link.to === null ? undefined : find(link.step + 1, link.to);
      if (!from || !to) return [];
      const h = Math.max(link.count * unit, 1.5);
      const y0 = from.y + from.out, y1 = to.y + to.in;
      from.out += link.count * unit;
      to.in += link.count * unit;
      const x0 = from.x + NODE, x1 = to.x, mid = (x0 + x1) / 2;
      return [{ ...link, d: `M${x0},${y0}C${mid},${y0} ${mid},${y1} ${x1},${y1}V${y1 + h}C${mid},${y1 + h} ${mid},${y0 + h} ${x0},${y0 + h}Z` }];
    });
  return { nodes: nodes.flat(), ribbons };
}

export function Journeys({ site, range, onRange }: { site: string; range: Range; onRange: (r: Range) => void }) {
  const { data, error, reload } = useData<Data>(`/api/sites/${site}/journeys?range=${range}`);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [focus, setFocus] = useState<{ step: number; key: string } | null>(null);
  const picture = data && data.sessions && width ? layout(data, Math.max(width, 720)) : null;
  const exits = (step: number, key: string) => data?.links.filter((l) => l.step === step && l.from === key && l.to === null).reduce((n, l) => n + l.count, 0) ?? 0;
  const onward = focus && data?.links.filter((l) => l.step === focus.step && l.from === focus.key).sort((a, b) => b.count - a.count);
  const focused = focus && picture?.nodes.find((n) => n.step === focus.step && n.key === focus.key);
  const isLit = (l: { step: number; from: string; to: string | null }) =>
    !focus || (l.step === focus.step && l.from === focus.key) || (l.step === focus.step - 1 && l.to === focus.key);

  return (
    <>
    <div className="hero">
      <h1 className="headline">{data?.sessions ? <>Follow <em>{num(data.sessions)} {data.sessions === 1 ? "visit" : "visits"}</em> from the first page to the fourth.</> : "Where visits go."}</h1>
      <RangePicker value={range} onChange={onRange} />
    </div>
    <section className="block">
      <header><h2>Page to page</h2><p>Choose a page to see where people went next and how many left. {range === "90d" || range === "12m" ? "Last 30 days." : `Counted ${WHEN[range]}.`}</p></header>
      {error && <Problem message={error} retry={reload} />}
      <div ref={ref} className="scroll-x">
        {!data && !error && <Skeleton height={HEIGHT} />}
        {data && !data.sessions && <Empty title="No journeys yet">They appear once people visit.</Empty>}
        {picture && (
          <svg width={Math.max(width, 720)} height={HEIGHT} className="flow" role="group" aria-label="Flow of visits between pages">
            {Array.from({ length: data!.steps.length }, (_, i) => (
              <text key={i} x={picture.nodes.find((n) => n.step === i + 1)!.x} y={14} className="step">{["First page", "Second", "Third", "Fourth"][i]}</text>
            ))}
            {picture.ribbons.map((r) => <path key={`${r.step}${r.from}${r.to}`} d={r.d} className={isLit(r) ? "ribbon" : "ribbon dim"} />)}
            {picture.nodes.map((n) => {
              const shown = n.key.length > 20 ? n.key.slice(0, 19) + "…" : n.key;
              return (
              <g key={`${n.step}${n.key}`} className="node" tabIndex={0} role="button" aria-pressed={focus?.step === n.step && focus.key === n.key}
                aria-label={`${shown} ${num(n.count)} visits, step ${n.step}, ${exits(n.step, n.key)} left here`}
                onClick={() => setFocus(focus?.step === n.step && focus.key === n.key ? null : { step: n.step, key: n.key })}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.dispatchEvent(new MouseEvent("click", { bubbles: true })); } }}>
                <rect x={n.x} y={n.y} width={NODE} height={n.h} rx="3" />
                <text x={n.x} y={n.y - 5}><tspan className="mono">{shown}</tspan> <tspan dx="4" className="count">{num(n.count)}</tspan></text>
                <title>{n.key}</title>
              </g>
              );
            })}
          </svg>
        )}
      </div>
      {focus && focused && onward && (
        <div className="onward">
          <h3><span className="mono">{focus.key}</span> at step {focus.step}</h3>
          <ul>
            {onward.map((l) => <li key={l.to ?? "exit"}><span className={l.to === null ? "left" : "mono"}>{l.to ?? "Left the site"}</span><b>{num(l.count)}</b><em>{share(l.count, focused.count)}</em></li>)}
          </ul>
        </div>
      )}
    </section>
    </>
  );
}
