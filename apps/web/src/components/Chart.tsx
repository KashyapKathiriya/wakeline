import type { Note, Point } from "@wakeline/shared";
import { useLayoutEffect, useRef, useState } from "react";
import { day, num, time } from "../format.ts";

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const watch = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round axis steps: 1, 2, 2.5 or 5 times a power of ten. */
function ticks(max: number) {
  const rough = Math.max(max, 4) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough && Number.isInteger(s)) ?? Math.ceil(rough);
  return Array.from({ length: Math.ceil(Math.max(max, 1) / step) + 1 }, (_, i) => i * step);
}

/** A monotone cubic: it bends between the points without rising above or dipping below them. */
function smooth(p: number[][]) {
  if (p.length < 2) return p.length ? `M${p[0]![0]},${p[0]![1]}` : "";
  const slope = p.slice(1).map((q, i) => (q[1]! - p[i]![1]!) / (q[0]! - p[i]![0]! || 1));
  const m = p.map((_, i) => {
    const a = slope[i - 1] ?? slope[0]!, b = slope[i] ?? slope.at(-1)!;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return p.slice(1).reduce((d, q, i) => {
    const step = (q[0]! - p[i]![0]!) / 3;
    return `${d}C${(p[i]![0]! + step).toFixed(1)},${(p[i]![1]! + m[i]! * step).toFixed(1)} ${(q[0]! - step).toFixed(1)},${(q[1]! - m[i + 1]! * step).toFixed(1)} ${q[0]!.toFixed(1)},${q[1]!.toFixed(1)}`;
  }, `M${p[0]![0]!.toFixed(1)},${p[0]![1]!.toFixed(1)}`);
}

interface Props { points: Point[]; values: number[]; previous: number[] | null; label: string; isTime?: boolean; notes: Note[]; }

export function Chart({ points, values, previous, label, isTime, notes }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const height = 250, left = 46, right = 12, top = 22, bottom = 26;
  const scale = ticks(Math.max(...values, ...(previous ?? [0])));
  const max = scale.at(-1)!;
  const inner = Math.max(width - left - right, 1);
  const x = (i: number) => left + (points.length === 1 ? inner / 2 : (i / (points.length - 1)) * inner);
  const y = (v: number) => top + (1 - v / max) * (height - top - bottom);
  const line = (series: number[]) => smooth(series.map((v, i) => [x(i), y(v)]));
  const format = isTime ? time : num;
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(inner / 76))));
  const nearest = (px: number) => Math.max(0, Math.min(points.length - 1, Math.round(((px - left) / inner) * (points.length - 1))));
  const noteAt = (i: number) => notes.filter((n) => n.day === points[i]?.at);
  const hovered = at === null || at >= points.length ? null : at;

  return (
    <div ref={ref} className="chart">
      {previous && (
        <div className="legend">
          <span><i className="key now" />This period</span><span><i className="key before" />Period before</span>
        </div>
      )}
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`${label} over time. Use left and right arrow keys to read each point.`} tabIndex={0}
          onPointerMove={(e) => setAt(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left))}
          onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            setAt((v) => Math.max(0, Math.min(points.length - 1, (v ?? points.length) + (e.key === "ArrowLeft" ? -1 : 1))));
          }}>
          <defs>
            <linearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--series)" stopOpacity=".18" /><stop offset="1" stopColor="var(--series)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {scale.map((v) => (
            <g key={v}>
              <line x1={left} x2={width - right} y1={y(v)} y2={y(v)} className="grid" />
              <text x={left - 10} y={y(v) + 4} textAnchor="end" className="tick">{format(v)}</text>
            </g>
          ))}
          {points.map((p, i) => (i % every === 0 ? <text key={p.at} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : "middle"} className="tick">{day(p.at)}</text> : null))}
          {previous && <path d={line(previous)} className="before" />}
          {points.length > 1 && <path d={`${line(values)}L${x(values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="url(#wash)" />}
          <path d={line(values)} className="now" />
          {points.length === 1 && <circle cx={x(0)} cy={y(values[0]!)} r="4" className="dot" />}
          {points.map((p, i) => noteAt(i).length > 0 && (
            <g key={p.at} className="note-flag"><line x1={x(i)} x2={x(i)} y1={top - 6} y2={y(0)} /><path d={`M${x(i)},${top - 16}l5,5l-5,5l-5,-5Z`} /></g>
          ))}
          {hovered !== null && (
            <g>
              <line x1={x(hovered)} x2={x(hovered)} y1={top} y2={y(0)} className="cross" />
              <circle cx={x(hovered)} cy={y(values[hovered]!)} r="4.5" className="dot" />
            </g>
          )}
        </svg>
      )}
      {hovered !== null && (
        <div className="tooltip" style={{ left: Math.min(Math.max(x(hovered) - 80, 0), width - 176), top: 8 }} aria-live="polite">
          <b>{day(points[hovered]!.at, true)}</b>
          <span><i className="key now" />{label}<em>{format(values[hovered]!)}</em></span>
          {previous && <span><i className="key before" />Before<em>{format(previous[hovered]!)}</em></span>}
          {noteAt(hovered).map((n) => <span key={n.id} className="tip-note">{n.text}</span>)}
        </div>
      )}
      <div className="sr-only"><table>
        <caption>{label} by date</caption>
        <tbody>{points.map((p, i) => <tr key={p.at}><th scope="row">{p.at}</th><td>{format(values[i]!)}</td></tr>)}</tbody>
      </table></div>
    </div>
  );
}

export function Spark({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const area = values.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(values.length - 1, 1)) * 156 + 2).toFixed(1)},${(34 - (v / max) * 30).toFixed(1)}`).join("");
  return <svg className="spark" viewBox="0 0 160 36" preserveAspectRatio="none" aria-hidden="true"><path d={`${area}L158,36L2,36Z`} className="under" /><path d={area} /></svg>;
}

/** Visitors per day in segments. `slot` picks a segment's colour; without it, the order does. */
export function Stacked({ labels, series, by = "site" }: { labels: string[]; series: { name: string; values: number[]; slot?: number }[]; by?: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  // Eight colours at most; further sites are summed rather than given an invented hue.
  const shown = series.length > 8
    ? [...series.slice(0, 7), { name: "Other sites", slot: 0, values: labels.map((_, i) => series.slice(7).reduce((n, s) => n + s.values[i]!, 0)) }]
    : series;
  const cls = (i: number) => `s${shown[i]!.slot ?? i + 1}`;
  const totals = labels.map((_, i) => shown.reduce((n, s) => n + (s.values[i] ?? 0), 0));
  const height = 230, left = 46, right = 12, top = 10, bottom = 26;
  const scale = ticks(Math.max(...totals, 0));
  const max = scale.at(-1)!;
  const slot = Math.max(width - left - right, 1) / Math.max(labels.length, 1);
  const bar = Math.min(24, Math.max(slot - (slot > 6 ? 2 : 0), 1));
  const y = (v: number) => top + (1 - v / max) * (height - top - bottom);
  const x = (i: number) => left + i * slot + (slot - bar) / 2;
  const every = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor((width - left) / 76))));
  const hovered = at === null || at >= labels.length ? null : at;

  return (
    <div ref={ref} className="chart">
      <div className="legend">{shown.map((s, i) => <span key={s.name}><i className={`swatch ${cls(i)}`} />{s.name}</span>)}</div>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Visitors over time by ${by}. Use left and right arrow keys to read each column.`} tabIndex={0}
          onPointerMove={(e) => setAt(Math.max(0, Math.min(labels.length - 1, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / slot))))}
          onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            setAt((v) => Math.max(0, Math.min(labels.length - 1, (v ?? labels.length) + (e.key === "ArrowLeft" ? -1 : 1))));
          }}>
          {scale.map((v) => (
            <g key={v}>
              <line x1={left} x2={width - right} y1={y(v)} y2={y(v)} className="grid" />
              <text x={left - 10} y={y(v) + 4} textAnchor="end" className="tick">{num(v)}</text>
            </g>
          ))}
          {labels.map((label, i) => {
            let sum = 0;
            return (
              <g key={label} className={hovered !== null && hovered !== i ? "column dim" : "column"}>
                {shown.map((s, k) => {
                  const value = s.values[i] ?? 0;
                  if (!value) return null;
                  const from = y(sum), to = y((sum += value));
                  // A 2px gap in the surface colour separates the segments.
                  return <rect key={s.name} className={cls(k)} x={x(i)} y={to} width={bar} height={Math.max(from - to - (bar > 4 ? 2 : 1), 1)} rx={sum === totals[i] ? Math.min(3, bar / 2) : 0} />;
                })}
                {i % every === 0 && <text x={i === 0 ? x(i) : x(i) + bar / 2} y={height - 6} textAnchor={i === 0 ? "start" : "middle"} className="tick">{day(label)}</text>}
              </g>
            );
          })}
        </svg>
      )}
      {hovered !== null && (
        <div className="tooltip" style={{ left: Math.min(Math.max(x(hovered) - 80, 0), width - 176), top: 8 }} aria-live="polite">
          <b>{day(labels[hovered]!, true)}</b>
          {shown.map((s, i) => <span key={s.name}><i className={`swatch ${cls(i)}`} />{s.name}<em>{num(s.values[hovered] ?? 0)}</em></span>)}
          <span className="tip-note">Total<em>{num(totals[hovered]!)}</em></span>
        </div>
      )}
      <div className="sr-only"><table>
        <caption>Visitors by date and {by}</caption>
        <thead><tr><th scope="col">Date</th>{shown.map((s) => <th scope="col" key={s.name}>{s.name}</th>)}</tr></thead>
        <tbody>{labels.map((l, i) => <tr key={l}><th scope="row">{l}</th>{shown.map((s) => <td key={s.name}>{s.values[i]}</td>)}</tr>)}</tbody>
      </table></div>
    </div>
  );
}
