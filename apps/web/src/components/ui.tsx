import { RANGES, type Range } from "@wakeline/shared";
import type { ReactNode } from "react";

export const Mark = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="mark">
    <g fill="none" strokeLinecap="round" strokeWidth="2.6">
      <path d="M26 16C19 16 12 13 5 6" /><path d="M26 16C19 16 12 19 5 26" /><path d="M22 16H9" opacity=".4" />
    </g>
    <circle cx="26" cy="16" r="3" />
  </svg>
);

const LABELS: Record<Range, string> = { today: "Today", "7d": "7 days", "30d": "30 days", "90d": "90 days", "12m": "12 months" };

export function RangePicker({ value, onChange, only }: { value: Range; onChange: (r: Range) => void; only?: Range[] }) {
  return (
    <div className="segmented" role="group" aria-label="Date range">
      {(only ?? (Object.keys(RANGES) as Range[])).map((r) => (
        <button key={r} type="button" aria-pressed={r === value} onClick={() => onChange(r)}>{LABELS[r]}</button>
      ))}
    </div>
  );
}

export function Delta({ now, before, lowerIsBetter = false }: { now: number; before: number | undefined; lowerIsBetter?: boolean }) {
  if (before === undefined || !before) return <span className="delta none">no earlier data</span>;
  const change = Math.round(((now - before) / before) * 100);
  if (!change) return <span className="delta">no change</span>;
  const good = change > 0 !== lowerIsBetter;
  return <span className={`delta ${good ? "good" : "bad"}`}>{change > 0 ? "▲" : "▼"} {Math.abs(change)}%</span>;
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty"><Mark size={44} /><h2>{title}</h2>{children && <p>{children}</p>}</div>
);

export const Problem = ({ message, retry }: { message: string; retry?: () => void }) => (
  <div className="problem" role="alert">{message}{retry && <button type="button" className="quiet" onClick={retry}>Try again</button>}</div>
);

export const Skeleton = ({ height = 240 }: { height?: number }) => <div className="skeleton" style={{ height }} role="status" aria-label="Loading" />;
