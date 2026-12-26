import { RAW_DAYS } from "@wakeline/shared";
import { dayTotals, dimRows } from "./aggregate.ts";
import { addDays, DAY, dayOf, type Env } from "./env.ts";

export const rolledThrough = async (db: D1Database): Promise<string> =>
  (await db.prepare("SELECT value FROM meta WHERE key = 'rolled_through'").first<{ value: string }>())?.value ?? "0000-00-00";

export async function rollupDay(db: D1Database, site: string, day: string) {
  const [totals, dims] = [await dayTotals(db, site, day, day), await dimRows(db, site, day, day)];
  const statements = [
    db.prepare("DELETE FROM daily WHERE site = ? AND day = ?").bind(site, day),
    db.prepare("DELETE FROM daily_dims WHERE site = ? AND day = ?").bind(site, day),
    ...totals.map((t) => db.prepare("INSERT INTO daily VALUES (?,?,?,?,?,?,?,?)")
      .bind(site, day, t.visitors, t.visits, t.views, t.bounces, t.duration, t.events)),
  ];
  // At most 100 values per dimension are kept for good; the tail is noise.
  const kept = new Map<string, number>();
  for (const row of dims) {
    const n = (kept.get(row.dim) ?? 0) + 1;
    kept.set(row.dim, n);
    if (n <= 100) statements.push(db.prepare("INSERT INTO daily_dims VALUES (?,?,?,?,?,?)")
      .bind(site, day, row.dim, row.key, row.visitors, row.views));
  }
  await db.batch(statements);
}

/** Hourly. Idempotent, so a failed or repeated run costs nothing but reads. */
export async function maintain(env: Env, now = Date.now()) {
  const db = env.DB;
  const today = dayOf(now);
  // Waiting an hour past midnight lets the last "end" beacons of yesterday arrive.
  const closed = addDays(dayOf(now - DAY / 24), -1);
  const done = await rolledThrough(db);
  if (done < closed) {
    const { results } = await db.prepare("SELECT DISTINCT site, day FROM hits WHERE day > ? AND day <= ? ORDER BY day LIMIT 40")
      .bind(done, closed).all<{ site: string; day: string }>();
    for (const r of results) await rollupDay(db, r.site, r.day);
    // If the batch was full there may be more, so only mark what is certainly complete.
    const through = results.length === 40 ? addDays(results[39]!.day, -1) : closed;
    if (through > done) {
      await db.prepare("INSERT INTO meta VALUES ('rolled_through', ?1) ON CONFLICT (key) DO UPDATE SET value = ?1").bind(through).run();
    }
  }
  const rolled = await rolledThrough(db);
  const cutoff = addDays(today, -RAW_DAYS);
  const purge = cutoff < rolled ? cutoff : rolled;
  await db.batch([
    db.prepare("DELETE FROM hits WHERE day <= ?").bind(purge),
    db.prepare("DELETE FROM events WHERE day <= ?").bind(purge),
    db.prepare("DELETE FROM sessions WHERE last < ?").bind(now - DAY),
    db.prepare("DELETE FROM salts WHERE day < ?").bind(addDays(today, -1)),
    db.prepare("DELETE FROM logins WHERE minute < ?").bind(Math.floor(now / 60_000) - 60),
  ]);
}
