// The only place raw rows are turned into numbers. Live queries and the nightly rollup both use it,
// so a day reads the same before and after it is rolled up.
import { FILTERS, type Dim, type Filters, type Flow, type Totals } from "@wakeline/shared";

export interface DayTotals extends Totals { day: string; }
export interface DimRow { day: string; dim: Dim; key: string; visitors: number; views: number; }

const COLUMN = { page: "path", source: "source", campaign: "campaign", country: "country", device: "device", browser: "browser", os: "os" } as const;

/** Builds a CTE named `h`: the hits that match, numbered within their visit. */
function base(site: string, from: string, to: string, filters: Filters) {
  const where: string[] = [];
  const values: string[] = [site, from, to];
  for (const key of FILTERS) {
    const value = filters[key];
    if (value === undefined) continue;
    values.push(value);
    where.push(`${COLUMN[key]} = ?${values.length}`);
  }
  const sql = `WITH h AS (
      SELECT day, visitor, session, path, source, campaign, country, device, browser, os, duration,
        row_number() OVER (PARTITION BY day, session ORDER BY ts, id) AS first,
        row_number() OVER (PARTITION BY day, session ORDER BY ts DESC, id DESC) AS last
      FROM hits WHERE site = ?1 AND day BETWEEN ?2 AND ?3 ${where.map((w) => "AND " + w).join(" ")}),
    e AS (
      SELECT day, visitor, session, name, label FROM events
      WHERE site = ?1 AND day BETWEEN ?2 AND ?3 ${where.length ? "AND (day, session) IN (SELECT day, session FROM h)" : ""})`;
  return { sql, values };
}

export async function dayTotals(db: D1Database, site: string, from: string, to: string, filters: Filters = {}): Promise<DayTotals[]> {
  const { sql, values } = base(site, from, to, filters);
  const { results } = await db.prepare(
    `${sql},
    s AS (SELECT day, session, count(*) AS n, sum(duration) AS d, min(visitor) AS visitor FROM h GROUP BY day, session),
    n AS (SELECT day, session, count(*) AS n FROM e WHERE name != 'outbound' GROUP BY day, session)
    SELECT s.day AS day, count(DISTINCT s.visitor) AS visitors, count(*) AS visits, sum(s.n) AS views,
      sum(s.n = 1 AND n.n IS NULL) AS bounces, sum(s.d) AS duration, coalesce(sum(n.n), 0) AS events
    FROM s LEFT JOIN n ON n.day = s.day AND n.session = s.session
    GROUP BY s.day ORDER BY s.day`,
  ).bind(...values).all<DayTotals>();
  return results;
}

const DIM_SELECTS: [Dim, string, string][] = [
  ...FILTERS.map((key): [Dim, string, string] => [key, COLUMN[key], "FROM h"]),
  ["entry", "path", "FROM h WHERE first = 1"],
  ["exit", "path", "FROM h WHERE last = 1"],
  ["event", "name", "FROM e WHERE name != 'outbound'"],
  ["outbound", "label", "FROM e WHERE name = 'outbound'"],
];

export async function dimRows(db: D1Database, site: string, from: string, to: string, filters: Filters = {}): Promise<DimRow[]> {
  const { sql, values } = base(site, from, to, filters);
  // One statement per dimension: D1 limits how many parts a compound SELECT may have.
  const batches = await db.batch<DimRow>(DIM_SELECTS.map(([dim, column, rest]) =>
    db.prepare(
      `${sql} SELECT day, '${dim}' AS dim, ${column} AS key, count(DISTINCT visitor) AS visitors, count(*) AS views
       ${rest} ${rest.includes("WHERE") ? "AND" : "WHERE"} ${column} != ''
       GROUP BY day, ${column} ORDER BY day, visitors DESC LIMIT 4000`,
    ).bind(...values),
  ));
  return batches.flatMap((b) => b.results);
}

export async function flowRows(db: D1Database, site: string, from: string, to: string, filters: Filters = {}): Promise<Flow["paths"]> {
  const { sql, values } = base(site, from, to, filters);
  const { results } = await db.prepare(
    `${sql},
    s AS (SELECT day, session, count(*) AS views, max(CASE WHEN first = 1 THEN path END) AS page, max(source) AS source FROM h GROUP BY day, session),
    acted AS (SELECT DISTINCT day, session FROM e WHERE name != 'outbound')
    SELECT s.source AS source, s.page AS page,
      CASE WHEN a.session IS NOT NULL THEN 'acted' WHEN s.views > 1 THEN 'explored' ELSE 'left' END AS outcome, count(*) AS count
    FROM s LEFT JOIN acted a ON a.day = s.day AND a.session = s.session
    WHERE s.page IS NOT NULL
    GROUP BY 1, 2, 3 ORDER BY count DESC LIMIT 2000`,
  ).bind(...values).all<Flow["paths"][number]>();
  return results;
}
