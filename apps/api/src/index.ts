import { EVENT_NAME, FILTERS, RANGES, cleanPath, type Filters, type FunnelStep, type Overview, type Range, type Site } from "@wakeline/shared";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { login, signedIn } from "./auth.ts";
import { randomHex } from "./crypto.ts";
import type { Env } from "./env.ts";
import { ingest, type Beacon } from "./ingest.ts";
import { flow, funnelCounts, funnels, journeys, live, speed, stats, summary } from "./queries.ts";
import { maintain } from "./rollup.ts";

type App = { Bindings: Env; Variables: { owner: boolean; site: SiteRow } };
type SiteRow = { id: string; name: string; domains: string; public: number };

export const app = new Hono<App>();

// Nothing the collector answers with belongs in search results.
app.use("*", async (c, next) => {
  await next();
  c.header("X-Robots-Tag", "noindex, nofollow");
});

// ---- collector: open to the tracked sites, answers 204 whatever happens ----
app.post("/e", bodyLimit({ maxSize: 2048, onError: (c) => c.body(null, 413) }), async (c) => {
  const origin = c.req.header("origin") ?? "";
  c.header("Access-Control-Allow-Origin", origin || "null");
  c.header("Vary", "Origin");
  try {
    const beacon = JSON.parse(await c.req.text()) as Beacon;
    await ingest(c.env, beacon, {
      ip: c.req.header("cf-connecting-ip") ?? "0.0.0.0",
      ua: c.req.header("user-agent") ?? "",
      language: c.req.header("accept-language") ?? "",
      origin,
      country: ((c.req.raw as { cf?: { country?: string } }).cf?.country ?? "") as string,
    });
  } catch (error) {
    if (!(error instanceof SyntaxError)) console.error("ingest failed", error instanceof Error ? error.message : error);
  }
  return c.body(null, 204);
});

// ---- dashboard API ----
app.use("/api/*", (c, next) =>
  cors({
    origin: (origin) => (c.env.DASHBOARD_ORIGINS.split(",").map((o) => o.trim()).includes(origin) ? origin : null),
    allowHeaders: ["authorization", "content-type"],
    allowMethods: ["GET", "POST", "PATCH", "DELETE"],
    maxAge: 86400,
  })(c, next));
app.use("/api/*", async (c, next) => {
  c.set("owner", await signedIn(c.env, c.req.header("authorization")));
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  await next();
});

const fail = (c: Context<App>, status: 400 | 401 | 404 | 429, message: string) => c.json({ error: message }, status);
const body = async (c: Context<App>) => ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
const range = (c: Context<App>): Range => {
  const r = c.req.query("range") ?? "7d";
  return Object.hasOwn(RANGES, r) ? (r as Range) : "7d";
};
const toSite = (row: SiteRow): Site => ({ id: row.id, name: row.name, domains: row.domains.split(","), public: row.public === 1 });

app.post("/api/login", async (c) => {
  const result = await login(c.env, String((await body(c)).password ?? ""));
  return "token" in result ? c.json(result) : fail(c, result.status, result.error);
});

async function visibleSites(c: Context<App>) {
  const { results } = await c.env.DB.prepare(`SELECT * FROM sites ${c.var.owner ? "" : "WHERE public = 1"} ORDER BY created, name`).all<SiteRow>();
  return results;
}

app.get("/api/sites", async (c) => c.json({ owner: c.var.owner, sites: (await visibleSites(c)).map(toSite) }));

app.get("/api/overview", async (c) => {
  const sites: Overview["sites"] = [];
  let labels: string[] = [];
  for (const row of await visibleSites(c)) {
    const { labels: dates, ...numbers } = await summary(c.env.DB, row.id, range(c));
    labels = dates;
    sites.push({ ...toSite(row), ...numbers, live: (await live(c.env.DB, row.id)).visitors });
  }
  return c.json({ labels, sites } satisfies Overview);
});

function siteInput(input: Record<string, unknown>) {
  const name = String(input.name ?? "").trim().slice(0, 60);
  const domains = (Array.isArray(input.domains) ? input.domains : [])
    .map((d) => String(d).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, ""))
    .filter((d) => /^[a-z0-9.-]{1,100}$/.test(d)).slice(0, 10);
  return name && domains.length ? { name, domains: domains.join(","), public: input.public ? 1 : 0 } : null;
}

app.post("/api/sites", async (c) => {
  if (!c.var.owner) return fail(c, 401, "Sign in first.");
  const input = siteInput(await body(c));
  if (!input) return fail(c, 400, "A site needs a name and at least one domain.");
  const id = randomHex(6);
  await c.env.DB.prepare("INSERT INTO sites VALUES (?, ?, ?, ?, ?)").bind(id, input.name, input.domains, input.public, Date.now()).run();
  return c.json(toSite({ id, ...input }), 201);
});

// Everything under a site: readable if it is public, writable only by the owner.
const site = new Hono<App>();
site.use("*", async (c, next) => {
  const row = await c.env.DB.prepare("SELECT * FROM sites WHERE id = ?").bind(c.req.param("site")).first<SiteRow>();
  // The same answer for "private" and "absent", so ids cannot be probed.
  if (!row || (!c.var.owner && row.public !== 1)) return fail(c, 404, "No such site.");
  if (c.req.method !== "GET" && !c.var.owner) return fail(c, 401, "Sign in first.");
  c.set("site", row);
  await next();
});

function filtersOf(c: Context<App>): Filters {
  const filters: Filters = {};
  for (const key of FILTERS) {
    const value = c.req.query(key);
    if (value) filters[key] = value.slice(0, 200);
  }
  return filters;
}
site.get("/stats", async (c) => c.json(await stats(c.env.DB, c.var.site.id, range(c), filtersOf(c))));
site.get("/flow", async (c) => c.json(await flow(c.env.DB, c.var.site.id, range(c), filtersOf(c))));
site.get("/live", async (c) => c.json(await live(c.env.DB, c.var.site.id)));
site.get("/journeys", async (c) => c.json(await journeys(c.env.DB, c.var.site.id, range(c))));
site.get("/speed", async (c) => c.json(await speed(c.env.DB, c.var.site.id, range(c))));
site.get("/funnels", async (c) => c.json(await funnels(c.env.DB, c.var.site.id, range(c))));

function funnelSteps(input: unknown): FunnelStep[] | null {
  if (!Array.isArray(input) || input.length < 2 || input.length > 6) return null;
  const steps: FunnelStep[] = [];
  for (const s of input as { type?: unknown; value?: unknown }[]) {
    const value = String(s?.value ?? "").trim();
    if (s?.type === "page" && value.startsWith("/")) steps.push({ type: "page", value: cleanPath(value) });
    else if (s?.type === "event" && EVENT_NAME.test(value)) steps.push({ type: "event", value });
    else return null;
  }
  return steps;
}

site.post("/funnels", async (c) => {
  const input = await body(c);
  const name = String(input.name ?? "").trim().slice(0, 60);
  const steps = funnelSteps(input.steps);
  if (!name || !steps) return fail(c, 400, "A funnel needs a name and 2 to 6 steps. Pages start with a slash.");
  const id = randomHex(6);
  await c.env.DB.prepare("INSERT INTO funnels VALUES (?, ?, ?, ?)").bind(id, c.var.site.id, name, JSON.stringify(steps)).run();
  return c.json({ id, name, steps, counts: await funnelCounts(c.env.DB, c.var.site.id, steps, range(c)) }, 201);
});
site.delete("/funnels/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM funnels WHERE id = ? AND site = ?").bind(c.req.param("id"), c.var.site.id).run();
  return c.body(null, 204);
});

site.post("/notes", async (c) => {
  const input = await body(c);
  const day = String(input.day ?? "");
  const text = String(input.text ?? "").trim().slice(0, 100);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !text) return fail(c, 400, "A note needs a date and some text.");
  const id = randomHex(6);
  await c.env.DB.prepare("INSERT INTO notes VALUES (?, ?, ?, ?)").bind(id, c.var.site.id, day, text).run();
  return c.json({ id, day, text }, 201);
});
site.delete("/notes/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM notes WHERE id = ? AND site = ?").bind(c.req.param("id"), c.var.site.id).run();
  return c.body(null, 204);
});

site.patch("/", async (c) => {
  const input = siteInput(await body(c));
  if (!input) return fail(c, 400, "A site needs a name and at least one domain.");
  await c.env.DB.prepare("UPDATE sites SET name = ?, domains = ?, public = ? WHERE id = ?").bind(input.name, input.domains, input.public, c.var.site.id).run();
  return c.json(toSite({ id: c.var.site.id, ...input }));
});
site.delete("/", async (c) => {
  const tables = ["hits", "events", "sessions", "daily", "daily_dims", "funnels", "notes"];
  await c.env.DB.batch([
    ...tables.map((t) => c.env.DB.prepare(`DELETE FROM ${t} WHERE site = ?`).bind(c.var.site.id)),
    c.env.DB.prepare("DELETE FROM sites WHERE id = ?").bind(c.var.site.id),
  ]);
  return c.body(null, 204);
});

app.route("/api/sites/:site", site);
app.get("/", (c) => c.text("Wakeline collector"));

export default {
  fetch: app.fetch,
  scheduled: (_event: ScheduledController, env: Env, ctx: ExecutionContext) => ctx.waitUntil(maintain(env)),
} satisfies ExportedHandler<Env>;
