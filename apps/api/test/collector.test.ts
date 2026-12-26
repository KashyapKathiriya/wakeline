import { beforeEach, describe, expect, it } from "vitest";
import app_, { app } from "../src/index.ts";
import { DAY, dayOf, type Env } from "../src/env.ts";
import { ingest, type Beacon, type Client } from "../src/ingest.ts";
import { flow, funnelCounts, journeys, speed, stats } from "../src/queries.ts";
import { maintain } from "../src/rollup.ts";
import { testDb } from "./d1.ts";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
const NOON = Date.parse("2026-12-20T12:00:00Z");
const alice: Client = { ip: "203.0.113.7", ua: UA, origin: "https://site.example", language: "en", country: "IN" };
const bob: Client = { ...alice, ip: "198.51.100.9", country: "DE" };

let env: Env;
let n = 0;
const view = (who: Client, path: string, at: number, extra: Partial<Beacon> = {}) =>
  ingest(env, { s: "site1", t: "view", id: `view${String(++n).padStart(6, "0")}`, p: path, ...extra }, who, at);
const count = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;

beforeEach(async () => {
  env = { DB: testDb(), DASHBOARD_PASSWORD: "correct horse battery", TOKEN_SECRET: "s", DASHBOARD_ORIGINS: "https://dash.example" };
  await env.DB.prepare("INSERT INTO sites VALUES ('site1', 'Site', 'site.example', 0, 1)").run();
});

describe("collecting", () => {
  it("stores no address and no user agent", async () => {
    expect(await view(alice, "/", NOON)).toBe("ok");
    const everything = JSON.stringify([
      (await env.DB.prepare("SELECT * FROM hits").all()).results,
      (await env.DB.prepare("SELECT * FROM sessions").all()).results,
    ]);
    expect(everything).not.toContain("203.0.113.7");
    expect(everything).not.toContain("AppleWebKit");
  });
  it("drops bots, other origins, unknown sites and junk", async () => {
    expect(await view({ ...alice, ua: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }, "/", NOON)).toBe("bot");
    expect(await view({ ...alice, language: "" }, "/", NOON)).toBe("bot");
    expect(await view({ ...alice, origin: "https://elsewhere.example" }, "/", NOON)).toBe("wrong origin");
    expect(await view({ ...alice, origin: "null" }, "/", NOON)).toBe("wrong origin");
    expect(await ingest(env, { s: "nope", t: "view", id: "abcdef123" }, alice, NOON)).toBe("unknown site");
    expect(await ingest(env, { s: "site1", t: "view", id: "x'; --" }, alice, NOON)).toBe("malformed");
    expect(await count("SELECT count(*) AS n FROM hits")).toBe(0);
  });
  it("cannot link a visitor from one day to the next", async () => {
    await view(alice, "/", NOON);
    await view(alice, "/", NOON + DAY);
    expect(await count("SELECT count(DISTINCT visitor) AS n FROM hits")).toBe(2);
  });
  it("keeps one visit across midnight and starts another after 30 idle minutes", async () => {
    const late = Date.parse("2026-12-20T23:55:00Z");
    await view(alice, "/", late);
    await view(alice, "/a", late + 10 * 60_000);
    expect(await count("SELECT count(DISTINCT session) AS n FROM hits")).toBe(1);
    await view(alice, "/b", late + 50 * 60_000);
    expect(await count("SELECT count(DISTINCT session) AS n FROM hits")).toBe(2);
  });
  it("only lets the visitor who made a view add its timing", async () => {
    await ingest(env, { s: "site1", t: "view", id: "mineview1", p: "/" }, alice, NOON);
    await ingest(env, { s: "site1", t: "end", id: "mineview1", d: 999999 }, bob, NOON + 1000);
    expect(await count("SELECT duration AS n FROM hits")).toBe(0);
    await ingest(env, { s: "site1", t: "end", id: "mineview1", d: 4200, sc: 80, v: { lcp: 1200 } }, alice, NOON + 5000);
    expect(await count("SELECT duration AS n FROM hits")).toBe(4200);
    expect(await count("SELECT lcp AS n FROM hits")).toBe(1200);
  });
});

async function traffic(at: number) {
  await view(alice, "/", at, { r: "github.com" });
  await view(alice, "/tools/json", at + 1000);
  await view(alice, "/tools/json", at + 2000); // a reload
  await ingest(env, { s: "site1", t: "event", id: "event000001", n: "tool_run", p: "/tools/json" }, alice, at + 3000);
  await ingest(env, { s: "site1", t: "event", id: "event000002", n: "outbound", l: "github.com", p: "/tools/json" }, alice, at + 4000);
  await view(bob, "/", at + 5000, { us: "newsletter" });
}

describe("reading", () => {
  it("counts visitors, visits, bounces and sources", async () => {
    await traffic(NOON);
    const s = await stats(env.DB, "site1", "7d", {}, NOON + 10_000);
    expect(s.totals).toMatchObject({ visitors: 2, visits: 2, views: 4, bounces: 1, events: 1 });
    expect(s.dims.source.map((r) => [r.key, r.views])).toEqual([["GitHub", 3], ["newsletter", 1]]);
    expect(s.dims.entry).toEqual([{ key: "/", visitors: 2, views: 2 }]);
    expect(s.dims.outbound[0]!.key).toBe("GitHub");
  });
  it("filters every number by the same visits", async () => {
    await traffic(NOON);
    const s = await stats(env.DB, "site1", "7d", { country: "DE" }, NOON + 10_000);
    expect(s.totals).toMatchObject({ visitors: 1, views: 1, events: 0 });
  });
  it("reads the same before and after a day is rolled up and its raw rows deleted", async () => {
    const at = NOON - 40 * DAY;
    await traffic(at);
    const now = NOON;
    const before = await stats(env.DB, "site1", "90d", {}, now);
    await maintain(env, now);
    expect(await count("SELECT count(*) AS n FROM hits")).toBe(0);
    expect(await count("SELECT count(*) AS n FROM salts")).toBe(0);
    const after = await stats(env.DB, "site1", "90d", {}, now);
    expect(after.totals).toEqual(before.totals);
    expect(after.dims).toEqual(before.dims);
    await maintain(env, now);
    expect((await stats(env.DB, "site1", "90d", {}, now)).totals).toEqual(before.totals);
  });
  it("does not roll up yesterday until late beacons have had an hour", async () => {
    await traffic(NOON);
    const midnight = Date.parse("2026-12-21T00:10:00Z");
    await maintain(env, midnight);
    expect(await count("SELECT count(*) AS n FROM daily")).toBe(0);
    await maintain(env, midnight + 3_600_000);
    expect(await count("SELECT count(*) AS n FROM daily")).toBe(1);
  });
  it("follows paths and funnels in order", async () => {
    await traffic(NOON);
    const j = await journeys(env.DB, "site1", "7d", NOON);
    expect(j.sessions).toBe(2);
    expect(j.links).toContainEqual({ step: 1, from: "/", to: "/tools/json", count: 1 });
    expect(j.links).toContainEqual({ step: 1, from: "/", to: null, count: 1 });
    const steps = [{ type: "page", value: "/" }, { type: "page", value: "/tools/json" }, { type: "event", value: "tool_run" }] as const;
    expect(await funnelCounts(env.DB, "site1", [...steps], "7d", NOON)).toEqual([2, 1, 1]);
    expect(await funnelCounts(env.DB, "site1", [...steps].reverse(), "7d", NOON)).toEqual([1, 0, 0]);
  });
  it("traces visits from source to landing page to outcome, and splits days by country", async () => {
    await traffic(NOON);
    const f = await flow(env.DB, "site1", "7d", {}, NOON);
    expect(f.visits).toBe(2);
    expect(f.paths).toContainEqual({ source: "GitHub", page: "/", outcome: "acted", count: 1 });
    expect(f.paths).toContainEqual({ source: "newsletter", page: "/", outcome: "left", count: 1 });
    expect((await flow(env.DB, "site1", "7d", { country: "DE" }, NOON)).visits).toBe(1);
    const s = await stats(env.DB, "site1", "7d", {}, NOON + 10_000);
    expect(s.split.country.map((c) => [c.key, c.values.at(-1)]).sort()).toEqual([["DE", 1], ["IN", 1]]);
  });
  it("reports the 75th percentile", async () => {
    for (const [i, lcp] of [1000, 2000, 3000, 9000].entries()) {
      await ingest(env, { s: "site1", t: "view", id: `speedview${i}`, p: "/" }, alice, NOON + i);
      await ingest(env, { s: "site1", t: "end", id: `speedview${i}`, v: { lcp } }, alice, NOON + 100 + i);
    }
    await env.DB.prepare("UPDATE hits SET ttfb = 100").run();
    const report = await speed(env.DB, "site1", "7d", NOON);
    expect(report.overall.lcp).toEqual({ p75: 3000, samples: 4, good: 2, poor: 1 });
  });
});

describe("dashboard API", () => {
  const call = (path: string, init: RequestInit = {}) => app.request(path, init, env);
  const signIn = async (password: string) => call("/api/login", { method: "POST", body: JSON.stringify({ password }) });

  it("keeps a private site private and opens a public one read-only", async () => {
    expect((await call("/api/sites/site1/stats")).status).toBe(404);
    await env.DB.prepare("UPDATE sites SET public = 1").run();
    expect((await call("/api/sites/site1/stats")).status).toBe(200);
    expect((await call("/api/sites/site1", { method: "DELETE" })).status).toBe(401);
    expect((await call("/api/sites", { method: "POST", body: "{}" })).status).toBe(401);
  });
  it("signs in with the password, rejects a forged token and limits guessing", async () => {
    const { token } = (await (await signIn("correct horse battery")).json()) as { token: string };
    expect((await call("/api/sites/site1/stats", { headers: { authorization: `Bearer ${token}` } })).status).toBe(200);
    const forged = `${Date.now() + 9e9}.${token.split(".")[1]}`;
    expect((await call("/api/sites/site1/stats", { headers: { authorization: `Bearer ${forged}` } })).status).toBe(404);
    for (let i = 0; i < 10; i++) expect((await signIn("guess")).status).toBe(401);
    expect((await signIn("correct horse battery")).status).toBe(429);
  });
  it("allows only the dashboard's origin to read", async () => {
    const res = await call("/api/sites", { headers: { origin: "https://evil.example" } });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
  it("answers the collector 204 whether or not it kept the beacon", async () => {
    const res = await call("/e", { method: "POST", body: "not json", headers: { origin: "https://site.example" } });
    expect(res.status).toBe(204);
    expect((await call("/e", { method: "POST", body: "x".repeat(5000) })).status).toBe(413);
  });
});

it("exports a scheduled handler", () => expect(typeof app_.scheduled).toBe("function"));
it("uses UTC days", () => expect(dayOf(NOON)).toBe("2026-12-20"));
