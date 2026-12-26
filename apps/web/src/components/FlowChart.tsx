import type { Flow, Outcome } from "@wakeline/shared";
import { useState } from "react";
import { slots } from "../colors.ts";
import { num, share } from "../format.ts";
import { useWidth } from "./Chart.tsx";

const OUTCOMES: { id: Outcome; label: string }[] = [
  { id: "acted", label: "Did something" }, { id: "explored", label: "Kept browsing" }, { id: "left", label: "Left" },
];
const HEIGHT = 360, GAP = 14, BAR = 8;

interface Node { key: string; label: string; count: number; colour: string; y: number; h: number; used: number; }

/** Keeps the biggest few and folds the rest into one. */
function top(paths: Flow["paths"], pick: (p: Flow["paths"][number]) => string, keep: number, rest: string) {
  const sums = new Map<string, number>();
  for (const p of paths) sums.set(pick(p), (sums.get(pick(p)) ?? 0) + p.count);
  const sorted = [...sums].sort((a, b) => b[1] - a[1]);
  const shown = sorted.slice(0, sorted.length > keep + 1 ? keep : keep + 1);
  const left = sorted.slice(shown.length).reduce((n, [, c]) => n + c, 0);
  const names = new Set(shown.map(([k]) => k));
  return { list: left ? [...shown, [rest, left] as [string, number]] : shown, of: (k: string) => (names.has(k) ? k : rest) };
}

function column(list: [string, number][], total: number, colour: (key: string, i: number) => string, label: (key: string) => string): Node[] {
  // A small floor, so that a source with one visit can still be read and pointed at.
  const floor = 16;
  const room = HEIGHT - GAP * (list.length - 1);
  const small = list.filter(([, c]) => (c / total) * room < floor);
  const unit = (room - small.length * floor) / (total - small.reduce((n, [, c]) => n + c, 0) || 1);
  let y = 0;
  return list.map(([key, count], i) => {
    const h = Math.max(count * unit, floor);
    const node = { key, label: label(key), count, colour: colour(key, i), y, h, used: 0 };
    y += h + GAP;
    return node;
  });
}

function ribbon(x0: number, a: number, ha: number, x1: number, b: number, hb: number) {
  const m = (x0 + x1) / 2;
  return `M${x0},${a}C${m},${a} ${m},${b} ${x1},${b}V${b + hb}C${m},${b + hb} ${m},${a + ha} ${x0},${a + ha}Z`;
}

function links(from: Node[], to: Node[], paths: Flow["paths"], a: (p: Flow["paths"][number]) => string, b: (p: Flow["paths"][number]) => string) {
  const sums = new Map<string, number>();
  for (const p of paths) sums.set(`${a(p)}\n${b(p)}`, (sums.get(`${a(p)}\n${b(p)}`) ?? 0) + p.count);
  const out: { from: Node; to: Node; count: number; a: number; ha: number; b: number; hb: number }[] = [];
  // Walking the left column, then the right, keeps ribbons from crossing where they need not.
  for (const f of from) {
    for (const t of to) {
      const count = sums.get(`${f.key}\n${t.key}`);
      if (!count) continue;
      const ha = (count / f.count) * f.h, hb = (count / t.count) * t.h;
      out.push({ from: f, to: t, count, a: f.y + f.used, ha, b: t.y + t.used, hb });
      f.used += ha;
      t.used += hb;
    }
  }
  return out;
}

interface Props { flow: Flow; onSource: (source: string) => void; onPage: (page: string) => void; }

/** Where visits came from, the page they landed on, and what they did next. */
export function FlowChart({ flow, onSource, onPage }: Props) {
  const [ref, measured] = useWidth<HTMLDivElement>();
  const [lit, setLit] = useState<string | null>(null);
  // On a phone the labels shrink rather than pushing the last column off the screen.
  const small = measured < 620;
  const width = Math.max(measured, 320);
  const sources = top(flow.paths, (p) => p.source || "Direct", 5, "Elsewhere");
  const pages = top(flow.paths, (p) => p.page, 4, "Other pages");
  const coloured = sources.list.map(([k]) => k).filter((k) => k !== "Direct" && k !== "Elsewhere");
  const given = slots("source", coloured);
  const left = column(sources.list, flow.visits, (k) => `c${given[coloured.indexOf(k)] ?? 0}`, (k) => k);
  const mid = column(pages.list, flow.visits, () => "ink", (k) => {
    const name = k === "/" ? "Home" : small && k !== "Other pages" ? k.slice(k.lastIndexOf("/")) : k;
    const most = small ? 14 : 26;
    return name.length > most ? name.slice(0, most - 1) + "…" : name;
  });
  const ends = OUTCOMES.map((o) => [o.id, flow.paths.filter((p) => p.outcome === o.id).reduce((n, p) => n + p.count, 0)] as [string, number]).filter(([, c]) => c);
  const right = column(ends, flow.visits, (k) => (k === "left" ? "c0" : "c1"), (k) => OUTCOMES.find((o) => o.id === k)!.label);
  const x = small ? [86, Math.round(width * 0.4), width - 100] : [132, Math.round(width * 0.46), width - 132];
  const first = links(left, mid, flow.paths, (p) => sources.of(p.source || "Direct"), (p) => pages.of(p.page));
  const second = links(mid, right, flow.paths, (p) => pages.of(p.page), (p) => p.outcome);
  const state = (keys: string[]) => (lit === null ? "" : keys.includes(lit) ? " on" : " off");
  // Pointing at a source also follows it past the landing page, in proportion.
  const through = lit?.startsWith("s:") ? links(
    mid.map((n) => ({ ...n, used: 0, count: n.count })), right.map((n) => ({ ...n, used: 0 })),
    flow.paths.filter((p) => `s:${sources.of(p.source || "Direct")}` === lit), (p) => pages.of(p.page), (p) => p.outcome,
  ) : null;

  const press = (act: (() => void) | undefined) => act && ({
    role: "button", tabIndex: 0, onClick: act,
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } },
  });
  const node = (n: Node, side: 0 | 1 | 2) => {
    const id = `${"spo"[side]}:${n.key}`;
    const act = side === 0 && n.key !== "Direct" && n.key !== "Elsewhere" ? () => onSource(n.key)
      : side === 1 && n.key !== "Other pages" ? () => onPage(n.key) : undefined;
    const cy = n.y + n.h / 2;
    const text = side === 0 ? { x: x[0]! - 12, y: cy + 5, textAnchor: "end" as const } : side === 1 ? { x: x[1]! + BAR + 9, y: n.y + 14 } : { x: x[2]! + BAR + 12, y: cy };
    return (
      <g key={id} className={`flow-node ${n.colour}${act ? " act" : ""}`} {...press(act)} onPointerEnter={() => setLit(id)} onFocus={() => setLit(id)} onBlur={() => setLit(null)}
        {...(act && { "aria-label": `${n.label} ${num(n.count)}, show only these visits` })}>
        <rect x={x[side]} y={n.y} width={BAR} height={n.h} rx="3" />
        <text {...text}>{n.label}{side === 0 && !small && <tspan className="count"> {num(n.count)}</tspan>}</text>
        {side === 2 && <text x={text.x} y={cy + 18} className="count">{share(n.count, flow.visits)}</text>}
      </g>
    );
  };

  return (
    <div ref={ref} className="flow-wrap" tabIndex={0} role="region" aria-label="How visits moved through the site">
      {measured > 0 && (
        <svg width={width} height={HEIGHT} className={small ? "sankey small" : "sankey"} onPointerLeave={() => setLit(null)}>
          <g className="ribbons">
            {first.map((l) => <path key={`${l.from.key}>${l.to.key}`} d={ribbon(x[0]! + BAR, l.a, l.ha, x[1]!, l.b, l.hb)} className={`${l.from.colour}${state([`s:${l.from.key}`, `p:${l.to.key}`])}`} />)}
            {second.map((l) => <path key={`${l.from.key}>${l.to.key}`} d={ribbon(x[1]! + BAR, l.a, l.ha, x[2]!, l.b, l.hb)} className={`${l.to.colour} ${through ? "off" : state([`p:${l.from.key}`, `o:${l.to.key}`])}`} />)}
            {through?.map((l) => <path key={`t${l.from.key}>${l.to.key}`} d={ribbon(x[1]! + BAR, l.a, l.ha, x[2]!, l.b, l.hb)} className={`${l.to.colour} on`} />)}
          </g>
          {left.map((n) => node(n, 0))}
          {mid.map((n) => node(n, 1))}
          {right.map((n) => node(n, 2))}
        </svg>
      )}
      <div className="sr-only"><table>
        <caption>Visits by source, landing page and outcome</caption>
        <thead><tr><th scope="col">Source</th><th scope="col">Landing page</th><th scope="col">Outcome</th><th scope="col">Visits</th></tr></thead>
        <tbody>{flow.paths.slice(0, 40).map((p, i) => <tr key={i}><td>{p.source || "Direct"}</td><td>{p.page}</td><td>{OUTCOMES.find((o) => o.id === p.outcome)!.label}</td><td>{p.count}</td></tr>)}</tbody>
      </table></div>
    </div>
  );
}
