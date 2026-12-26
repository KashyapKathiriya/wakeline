import { useState } from "react";
import world from "../geo/world.json";
import { country, num } from "../format.ts";

const dots = new Map<string, string>();
for (const [x, y, code] of world.dots as [number, number, string][]) dots.set(code, `${dots.get(code) ?? ""}M${x} ${y}h0`);
const centres = world.centres as unknown as Record<string, [number, number]>;

interface Props {
  values: { key: string; visitors: number }[];
  /** A country picked elsewhere, for instance by pointing at its row. */
  lit?: string | null;
  onPick?: (code: string) => void;
  /** Countries to mark with a moving ring, for people who are there now. */
  pulse?: string[];
}

/** The world as dots, darker where more visitors are. The list beside it says the same in words. */
export function WorldMap({ values, lit, onPick, pulse = [] }: Props) {
  const [over, setOver] = useState<string | null>(null);
  const by = new Map(values.map((v) => [v.key, v.visitors]));
  const max = Math.max(...by.values(), 1);
  // Square root, so that one big country does not leave the rest looking empty.
  const level = (code: string) => (by.has(code) ? Math.max(1, Math.ceil(Math.sqrt(by.get(code)! / max) * 4)) : 0);
  const shown = over ?? lit ?? null;
  const at = shown ? centres[shown] : undefined;

  return (
    <div className="map" onPointerLeave={() => setOver(null)}>
      <svg viewBox={`0 0 ${world.width} ${world.height}`} aria-hidden="true">
        {[...dots].map(([code, d]) => (
          <path key={code} d={d} className={`land l${level(code)}${shown === code ? " lit" : ""}`}
            onPointerEnter={() => setOver(code || null)} onClick={() => by.has(code) && onPick?.(code)} />
        ))}
        {/* Places too small to own a dot still get one when somebody is there. */}
        {[...by.keys()].filter((c) => !dots.has(c) && centres[c]).map((c) => (
          <circle key={c} cx={centres[c]![0]} cy={centres[c]![1]} r="1.6" className={`speck l${level(c)}`}
            onPointerEnter={() => setOver(c)} onClick={() => onPick?.(c)} />
        ))}
        {pulse.filter((c) => centres[c]).map((c) => (
          <g key={c} transform={`translate(${centres[c]![0]} ${centres[c]![1]})`} className="beacon">
            <circle r="5" /><circle r="5" /><circle r="1.8" />
          </g>
        ))}
      </svg>
      {shown && at && (
        <p className="map-tip" style={{ left: `${(at[0] / world.width) * 100}%`, top: `${(at[1] / world.height) * 100}%` }}>
          <b>{country(shown)}</b>{by.has(shown) ? `${num(by.get(shown)!)} ${by.get(shown) === 1 ? "visitor" : "visitors"}` : "No visitors"}
        </p>
      )}
    </div>
  );
}
