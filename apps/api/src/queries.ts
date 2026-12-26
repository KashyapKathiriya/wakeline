import {
  DIMS, RANGES, RAW_DAYS, VITALS,
  type Dim, type Filters, type Flow, type Funnel, type FunnelStep, type Journeys, type Live, type Note, type Point,
  type Range, type Row, type Speed, type Split, type Stats, type Totals, type Vital,
} from "@wakeline/shared";
import { dayTotals, dimRows, flowRows, type DayTotals, type DimRow } from "./aggregate.ts";
import { addDays, DAY, dayOf } from "./env.ts";
import { insights } from "./insights.ts";
import { rolledThrough } from "./rollup.ts";

const zero = (): Totals => ({ visitors: 0, visits: 0, views: 0, bounces: 0, duration: 0, events: 0 });
function add(into: Totals, from: Totals) {
  for (const key of Object.keys(zero()) as (keyof Totals)[]) into[key] += from[key];
  return into;
}

/** Rolled-up days come from the summaries, the rest from raw rows. Filters need raw rows. */
async function collect(db: D1Database, site: string, from: string, to: string, filters: Filters, withDims = true) {
  const filtered = Object.keys(filters).length > 0;
  const done = filtered ? "0000-00-00" : await rolledThrough(db);
  let days: DayTotals[] = [];
  let dims: DimRow[] = [];
  if (from <= done) {
    const upto = to < done ? to : done;
    days = (await db.prepare("SELECT * FROM daily WHERE site = ? AND day BETWEEN ? AND ? ORDER BY day").bind(site, from, upto).all<DayTotals>()).results;
    if (withDims) dims = (await db.prepare("SELECT day, dim, key, visitors, views FROM daily_dims WHERE site = ? AND day BETWEEN ? AND ?")
      .bind(site, from, upto).all<DimRow>()).results;
  }
  const rawFrom = from > done ? from : addDays(done, 1);
  if (rawFrom <= to) {
    days = days.concat(await dayTotals(db, site, rawFrom, to, filters));
    if (withDims) dims = dims.concat(await dimRows(db, site, rawFrom, to, filters));
  }
  return { days, dims };
}

function ranked(dims: DimRow[]): Record<Dim, Row[]> {
  const maps = Object.fromEntries(DIMS.map((d) => [d, new Map<string, Row>()])) as Record<Dim, Map<string, Row>>;
  for (const row of dims) {
    const map = maps[row.dim];
    const found = map.get(row.key) ?? { key: row.key, visitors: 0, views: 0 };
    found.visitors += row.visitors;
    found.views += row.views;
    map.set(row.key, found);
  }
  return Object.fromEntries(DIMS.map((d) => [d,
    [...maps[d].values()].sort((a, b) => b.visitors - a.visitors || b.views - a.views || a.key.localeCompare(b.key)).slice(0, 50),
  ])) as Record<Dim, Row[]>;
}

const total = (days: DayTotals[]) => days.reduce((sum, d) => add(sum, d), zero());

/** The five biggest of a dimension, day by day. */
function splitByDay(rows: DimRow[], dim: "country" | "source", top: Row[], from: string, length: number): Split[] {
  return top.slice(0, 5).map(({ key }) => {
    const values = new Array<number>(length).fill(0);
    for (const row of rows) {
      if (row.dim !== dim || row.key !== key) continue;
      const i = Math.round((Date.parse(row.day) - Date.parse(from)) / DAY);
      if (i >= 0 && i < length) values[i] = row.visitors;
    }
    return { key, values };
  });
}

/** Visits from source to landing page to outcome, over at most the raw window. */
export async function flow(db: D1Database, site: string, range: Range, filters: Filters, now = Date.now()): Promise<Flow> {
  const { from, to } = window_(range, now, true);
  const paths = await flowRows(db, site, from, to, filters);
  return { visits: paths.reduce((n, p) => n + p.count, 0), paths };
}

export function window_(range: Range, now: number, filtered = false) {
  const wanted = RANGES[range];
  const length = filtered ? Math.min(wanted, RAW_DAYS) : wanted;
  const to = dayOf(now);
  return { from: addDays(to, 1 - length), to, length, clamped: length < wanted };
}

async function hourly(db: D1Database, site: string, day: string, filters: Filters, now: number): Promise<Point[]> {
  const { results } = await db.prepare(
    `SELECT CAST((ts % 86400000) / 3600000 AS INTEGER) AS hour, count(DISTINCT visitor) AS visitors,
       count(DISTINCT session) AS visits, count(*) AS views, sum(duration) AS duration
     FROM hits WHERE site = ? AND day = ? ${Object.keys(filters).map((k) => `AND ${k === "page" ? "path" : k} = ?`).join(" ")}
     GROUP BY hour`,
  ).bind(site, day, ...Object.values(filters)).all<Partial<Totals> & { hour: number }>();
  const last = new Date(now).getUTCHours();
  return Array.from({ length: last + 1 }, (_, hour) => {
    const { hour: _hour, ...found } = results.find((r) => r.hour === hour) ?? { hour };
    return { at: `${day}T${String(hour).padStart(2, "0")}:00`, ...zero(), ...found };
  });
}

export async function stats(db: D1Database, site: string, range: Range, filters: Filters, now = Date.now()): Promise<Stats> {
  const filtered = Object.keys(filters).length > 0;
  const { from, to, length, clamped } = window_(range, now, filtered);
  const current = await collect(db, site, from, to, filters);
  const dims = ranked(current.dims);

  // The period before is only compared when all of it exists in the form this query needs.
  const prevFrom = addDays(from, -length);
  const prevTo = addDays(from, -1);
  const tooOld = filtered && prevFrom < addDays(to, 1 - RAW_DAYS);
  const before = tooOld ? null : await collect(db, site, prevFrom, prevTo, filters);
  const previous = before && before.days.length ? total(before.days) : null;
  const beforeDims = before ? ranked(before.dims) : null;

  const byDay = (days: DayTotals[], start: string) => Array.from({ length }, (_, i) => {
    const at = addDays(start, i);
    const { day: _day, ...found } = days.find((d) => d.day === at) ?? { day: at, ...zero() };
    return { at, ...found };
  });
  const series = range === "today" ? await hourly(db, site, to, filters, now) : byDay(current.days, from);
  const previousSeries = range === "today" || !previous ? null : byDay(before!.days, prevFrom).map((p) => p.visitors);
  const totals = total(current.days);
  const notes = (await db.prepare("SELECT id, day, text FROM notes WHERE site = ? AND day BETWEEN ? AND ? ORDER BY day").bind(site, from, to).all<Note>()).results;

  return {
    range, from, to, clamped, totals, previous, series, previousSeries, dims, notes,
    split: range === "today" ? { country: [], source: [] } : {
      country: splitByDay(current.dims, "country", dims.country, from, length),
      source: splitByDay(current.dims, "source", dims.source, from, length),
    },
    before: previous && beforeDims ? { country: beforeDims.country, source: beforeDims.source } : null,
    insights: filtered || range === "today" ? []
      : insights(totals, previous, dims.source, beforeDims?.source ?? [], dims.page, beforeDims?.page ?? []),
  };
}

export async function summary(db: D1Database, site: string, range: Range, now = Date.now()) {
  const { from, to, length } = window_(range, now);
  const current = await collect(db, site, from, to, {}, false);
  const before = await collect(db, site, addDays(from, -length), addDays(from, -1), {}, false);
  const spark = range === "today"
    ? (await hourly(db, site, to, {}, now)).map((p) => p.visitors)
    : Array.from({ length }, (_, i) => current.days.find((d) => d.day === addDays(from, i))?.visitors ?? 0);
  const labels = Array.from({ length: spark.length }, (_, i) =>
    range === "today" ? `${to}T${String(i).padStart(2, "0")}:00` : addDays(from, i));
  return { totals: total(current.days), previous: total(before.days).visitors, spark, labels };
}

export async function live(db: D1Database, site: string, now = Date.now()): Promise<Live> {
  const since = now - 30 * 60_000;
  const days = [dayOf(now), dayOf(since)];
  const { results } = await db.prepare(
    "SELECT ts, seen, visitor, path, country, device, source FROM hits WHERE site = ? AND day IN (?, ?) AND seen >= ? ORDER BY ts DESC LIMIT 2000",
  ).bind(site, ...days, since).all<{ ts: number; seen: number; visitor: string; path: string; country: string; device: string; source: string }>();
  // Each visitor's newest view is where they are now.
  const current = new Map<string, (typeof results)[number]>();
  for (const hit of results) if (hit.seen >= now - 5 * 60_000 && !current.has(hit.visitor)) current.set(hit.visitor, hit);
  const count = (pick: (h: (typeof results)[number]) => string): Row[] => {
    const map = new Map<string, number>();
    for (const hit of current.values()) if (pick(hit)) map.set(pick(hit), (map.get(pick(hit)) ?? 0) + 1);
    return [...map].map(([key, n]) => ({ key, visitors: n, views: n })).sort((a, b) => b.visitors - a.visitors);
  };
  const minutes = new Array<number>(30).fill(0);
  for (const hit of results) {
    const slot = 29 - Math.floor((now - hit.ts) / 60_000);
    if (slot >= 0 && slot < 30) minutes[slot]!++;
  }
  return {
    visitors: current.size,
    pages: count((h) => h.path),
    countries: count((h) => h.country),
    minutes,
    recent: results.slice(0, 12).map((h) => ({ at: h.ts, path: h.path, country: h.country, device: h.device, source: h.source })),
  };
}

const COLUMNS = 4;
const PER_COLUMN = 6;
export const OTHER = "Other pages";

export async function journeys(db: D1Database, site: string, range: Range, now = Date.now()): Promise<Journeys> {
  const { from, to } = window_(range, now, true);
  // A reload is not a step, so repeats of the same page are collapsed first.
  const { results } = await db.prepare(
    `WITH a AS (SELECT day, session, path, ts, id, lag(path) OVER (PARTITION BY day, session ORDER BY ts, id) AS before
                FROM hits WHERE site = ? AND day BETWEEN ? AND ?),
     b AS (SELECT day, session, path, row_number() OVER (PARTITION BY day, session ORDER BY ts, id) AS step
           FROM a WHERE before IS NULL OR before != path),
     c AS (SELECT step, path, lead(path) OVER (PARTITION BY day, session ORDER BY step) AS next FROM b)
     SELECT step, path, next, count(*) AS count FROM c WHERE step <= ${COLUMNS} GROUP BY step, path, next`,
  ).bind(site, from, to).all<{ step: number; path: string; next: string | null; count: number }>();

  const columns = Array.from({ length: COLUMNS }, (_, i) => {
    const map = new Map<string, number>();
    for (const r of results) if (r.step === i + 1) map.set(r.path, (map.get(r.path) ?? 0) + r.count);
    const sorted = [...map].sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, PER_COLUMN).map(([key, count]) => ({ key, count }));
    const rest = sorted.slice(PER_COLUMN).reduce((n, [, c]) => n + c, 0);
    if (rest) top.push({ key: OTHER, count: rest });
    return top;
  }).filter((c) => c.length);

  const name = (step: number, path: string) => (columns[step - 1]?.some((n) => n.key === path) ? path : OTHER);
  const links = new Map<string, Journeys["links"][number]>();
  for (const r of results) {
    if (r.step > columns.length) continue;
    if (r.step === COLUMNS && r.next !== null) continue;
    const link = { step: r.step, from: name(r.step, r.path), to: r.next === null ? null : name(r.step + 1, r.next), count: r.count };
    const key = JSON.stringify([link.step, link.from, link.to]);
    const found = links.get(key);
    if (found) found.count += r.count;
    else links.set(key, link);
  }
  return { sessions: columns[0]?.reduce((n, c) => n + c.count, 0) ?? 0, steps: columns, links: [...links.values()] };
}

/** How many visits reached each step, in order, within the same day. */
export async function funnelCounts(db: D1Database, site: string, steps: FunnelStep[], range: Range, now = Date.now()): Promise<number[]> {
  const { from, to } = window_(range, now, true);
  const values: string[] = [site, from, to];
  const ctes = steps.map((step, i) => {
    values.push(step.value);
    const source = step.type === "page" ? `hits x` : `events x`;
    const match = step.type === "page" ? "x.path" : "x.name";
    const after = i ? `JOIN s${i - 1} p ON p.day = x.day AND p.session = x.session AND x.ts >= p.ts` : "";
    return `s${i} AS (SELECT x.day, x.session, min(x.ts) AS ts FROM ${source} ${after}
      WHERE x.site = ?1 AND x.day BETWEEN ?2 AND ?3 AND ${match} = ?${values.length} GROUP BY x.day, x.session)`;
  });
  const row = await db.prepare(`WITH ${ctes.join(", ")} SELECT ${steps.map((_, i) => `(SELECT count(*) FROM s${i}) AS c${i}`).join(", ")}`)
    .bind(...values).first<Record<string, number>>();
  return steps.map((_, i) => row?.[`c${i}`] ?? 0);
}

export async function funnels(db: D1Database, site: string, range: Range, now = Date.now()): Promise<Funnel[]> {
  const { results } = await db.prepare("SELECT id, name, steps FROM funnels WHERE site = ? ORDER BY name").bind(site)
    .all<{ id: string; name: string; steps: string }>();
  const out: Funnel[] = [];
  for (const f of results) {
    const steps = JSON.parse(f.steps) as FunnelStep[];
    out.push({ id: f.id, name: f.name, steps, counts: await funnelCounts(db, site, steps, range, now) });
  }
  return out;
}

const vitals = Object.keys(VITALS) as Vital[];
/** The 75th percentile by the nearest-rank method, as web.dev reports these metrics. */
export const p75 = (sorted: number[]) => (sorted.length ? sorted[Math.ceil(sorted.length * 0.75) - 1]! : null);

export async function speed(db: D1Database, site: string, range: Range, now = Date.now()): Promise<Speed> {
  const { from, to } = window_(range, now, true);
  const { results } = await db.prepare(
    `SELECT path, ${vitals.join(", ")} FROM hits WHERE site = ? AND day BETWEEN ? AND ?
     AND (ttfb IS NOT NULL OR lcp IS NOT NULL) ORDER BY ts DESC LIMIT 20000`,
  ).bind(site, from, to).all<{ path: string } & Record<Vital, number | null>>();
  const values = (rows: typeof results, v: Vital) => rows.map((r) => r[v]).filter((n): n is number => n !== null).sort((a, b) => a - b);
  const overall = Object.fromEntries(vitals.map((v) => {
    const all = values(results, v);
    return [v, {
      p75: p75(all), samples: all.length,
      good: all.filter((n) => n <= VITALS[v].good).length,
      poor: all.filter((n) => n > VITALS[v].poor).length,
    }];
  })) as Speed["overall"];
  const byPath = new Map<string, typeof results>();
  for (const r of results) {
    const rows = byPath.get(r.path);
    if (rows) rows.push(r);
    else byPath.set(r.path, [r]);
  }
  const pages = [...byPath].sort((a, b) => b[1].length - a[1].length).slice(0, 25).map(([path, rows]) => ({
    path, samples: rows.length,
    ...(Object.fromEntries(vitals.map((v) => [v, p75(values(rows, v))])) as Record<Vital, number | null>),
  }));
  return { from, to, overall, pages };
}
