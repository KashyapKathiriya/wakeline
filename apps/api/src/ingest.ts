import { cleanPath, EVENT_NAME } from "@wakeline/shared";
import { hmac, randomHex } from "./crypto.ts";
import { addDays, dayOf, type Env } from "./env.ts";
import { describe, isBot, sourceName } from "./ua.ts";

const SESSION_GAP = 30 * 60_000;
/** A visit that sends more than this is a script, not a person. */
const SESSION_CAP = 500;

export interface Beacon {
  s?: unknown; t?: unknown; id?: unknown; p?: unknown; r?: unknown; us?: unknown; uc?: unknown;
  n?: unknown; l?: unknown; d?: unknown; sc?: unknown; v?: Record<string, unknown>;
}
export interface Client { ip: string; ua: string; origin: string; language: string; country: string; }

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const whole = (value: unknown, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.min(Math.round(value), max) : null;
/** Campaign labels only: anything with spaces, an @ or a long run of characters is dropped. */
const tag = (value: unknown) => {
  const s = text(value, 60).toLowerCase();
  return /^[a-z0-9_.-]{1,40}$/.test(s) ? s : "";
};

export async function saltFor(db: D1Database, day: string): Promise<string> {
  const read = () => db.prepare("SELECT salt FROM salts WHERE day = ?").bind(day).first<{ salt: string }>();
  const found = await read();
  if (found) return found.salt;
  await db.prepare("INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)").bind(day, randomHex(32)).run();
  return (await read())!.salt;
}

const visitorHash = async (salt: string, site: string, c: Client) => (await hmac(salt, `${site}\n${c.ip}\n${c.ua}`)).slice(0, 24);

function originAllowed(origin: string, domains: string): boolean {
  try {
    const host = new URL(origin).hostname;
    return domains.split(",").includes(host);
  } catch { return false; }
}

/** Returns why a beacon was dropped, or "ok". The HTTP response never says which. */
export async function ingest(env: Env, beacon: Beacon, client: Client, now = Date.now()): Promise<string> {
  const db = env.DB;
  const siteId = text(beacon.s, 40);
  const id = text(beacon.id, 24);
  if (!siteId || !/^[a-z0-9]{6,24}$/.test(id)) return "malformed";
  if (isBot(client.ua) || !client.language) return "bot";

  const site = await db.prepare("SELECT domains FROM sites WHERE id = ?").bind(siteId).first<{ domains: string }>();
  if (!site) return "unknown site";
  if (!originAllowed(client.origin, site.domains)) return "wrong origin";

  const day = dayOf(now);
  const yesterday = addDays(day, -1);
  const visitor = await visitorHash(await saltFor(db, day), siteId, client);

  if (beacon.t === "end" || beacon.t === "ping") {
    const v = beacon.v ?? {};
    // The visitor must match, so knowing a view id is not enough to rewrite it.
    const old = await db.prepare("SELECT salt FROM salts WHERE day = ?").bind(yesterday).first<{ salt: string }>();
    const earlier = old ? await visitorHash(old.salt, siteId, client) : visitor;
    await db.prepare(
      `UPDATE hits SET seen = ?1, duration = max(duration, ?2), scroll = max(scroll, ?3),
         lcp = coalesce(?4, lcp), inp = coalesce(?5, inp), cls = coalesce(?6, cls), fcp = coalesce(?7, fcp), ttfb = coalesce(?8, ttfb)
       WHERE site = ?9 AND day IN (?10, ?11) AND id = ?12 AND visitor IN (?13, ?14)`,
    ).bind(now, whole(beacon.d, 3_600_000) ?? 0, whole(beacon.sc, 100) ?? 0,
      whole(v.lcp, 120_000), whole(v.inp, 60_000), whole(v.cls, 10_000), whole(v.fcp, 120_000), whole(v.ttfb, 120_000),
      siteId, day, yesterday, id, visitor, earlier).run();
    await db.prepare("UPDATE sessions SET last = ? WHERE site = ? AND visitor IN (?, ?)").bind(now, siteId, visitor, earlier).run();
    return "ok";
  }

  if (beacon.t !== "view" && beacon.t !== "event") return "malformed";
  const name = text(beacon.n, 41);
  if (beacon.t === "event" && !EVENT_NAME.test(name)) return "bad event name";

  type Open = { session: string; last: number; count: number; source: string; campaign: string };
  const find = (who: string) =>
    db.prepare("SELECT session, last, count, source, campaign FROM sessions WHERE site = ? AND visitor = ?").bind(siteId, who).first<Open>();
  let open = await find(visitor);
  if (!open) {
    // A visit that runs past midnight UTC keeps going under the new day's hash.
    const old = await db.prepare("SELECT salt FROM salts WHERE day = ?").bind(yesterday).first<{ salt: string }>();
    if (old) open = await find(await visitorHash(old.salt, siteId, client));
  }
  if (open && now - open.last > SESSION_GAP) open = null;
  if (open && open.count >= SESSION_CAP) return "rate limited";

  const referrer = sourceName(text(beacon.r, 200));
  const session = open?.session ?? randomHex(8);
  const source = open ? open.source : tag(beacon.us) || referrer;
  const campaign = open ? open.campaign : tag(beacon.uc);
  const path = cleanPath(text(beacon.p, 400));

  const remember = db.prepare(
    `INSERT INTO sessions (site, visitor, session, last, count, source, campaign) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6)
     ON CONFLICT (site, visitor) DO UPDATE SET session = ?3, last = ?4, source = ?5, campaign = ?6,
       count = CASE WHEN sessions.session = ?3 THEN sessions.count + 1 ELSE 1 END`,
  ).bind(siteId, visitor, session, now, source, campaign);

  if (beacon.t === "event") {
    // An event with no visit behind it (a script, or a page left open for hours) is not counted.
    if (!open) return "no visit";
    const label = name === "outbound" ? sourceName(text(beacon.l, 200)) : "";
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO events (site, day, id, ts, visitor, session, name, label, path) VALUES (?,?,?,?,?,?,?,?,?)")
        .bind(siteId, day, id, now, visitor, session, name, label, path),
      remember,
    ]);
    return "ok";
  }

  const { os, browser, device } = describe(client.ua);
  const country = /^[A-Z]{2}$/.test(client.country) && client.country !== "XX" ? client.country : "";
  await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO hits (site, day, id, ts, seen, visitor, session, path, source, campaign, country, device, browser, os)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(siteId, day, id, now, now, visitor, session, path, source, campaign, country, device, browser, os),
    remember,
  ]);
  return "ok";
}
