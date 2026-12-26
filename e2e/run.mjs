// A real browser, the real script, the real collector under `wrangler dev`, and the dashboard.
import { spawn, execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const root = new URL("..", import.meta.url).pathname;
const apiDir = root + "apps/api";
const state = root + "test-results/d1";
const API = "http://localhost:8790", DASH = "http://localhost:5180", SITE = "http://localhost:5181";
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", VITE_API_URL: API };
const children = [];
const start = (cwd, args) => children.push(spawn("pnpm", ["exec", ...args], { cwd, env, stdio: "ignore", detached: true }));
const until = async (url) => {
  for (let i = 0; i < 80; i++) {
    try { await fetch(url); return; } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
  throw new Error(`${url} did not start`);
};

// The tracked site, with the strictest settings the real ones use.
const testSite = createServer((req, res) => {
  res.writeHead(200, {
    "content-type": "text/html",
    "referrer-policy": "no-referrer",
    "content-security-policy": `default-src 'self'; script-src 'self' ${API}; connect-src 'self' ${API}`,
  });
  res.end(`<!doctype html><title>t</title><body style="height:3000px"><h1>Test page</h1>
    <input value="secret-typed-text"><a id="out" href="https://github.com/private/path" target="_blank">out</a>
    <script defer src="${API}/w.js" data-site="SITE_ID" data-mask="/v/*"></script>`.replace("SITE_ID", siteId));
});
let siteId = "";

try {
  rmSync(state, { recursive: true, force: true });
  execFileSync("pnpm", ["exec", "wrangler", "d1", "migrations", "apply", "wakeline", "--local", "--persist-to", state], { cwd: apiDir, env, stdio: "ignore" });
  start(apiDir, ["wrangler", "dev", "--port", "8790", "--persist-to", state, "--var", `DASHBOARD_ORIGINS:${DASH}`, "--var", "DASHBOARD_PASSWORD:e2e-password-long-enough", "--var", "TOKEN_SECRET:e2e-secret"]);
  start(root + "apps/web", ["vite", "--port", "5180", "--strictPort"]);
  testSite.listen(5181);
  await until(API + "/"); await until(DASH);

  const browser = await chromium.launch();

  // Sign in and add the site through the dashboard itself.
  const dash = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const problems = [];
  dash.on("pageerror", (e) => problems.push(e.message));
  await dash.goto(DASH);
  await dash.getByLabel("Password").fill("e2e-password-long-enough");
  await dash.getByRole("button", { name: "Sign in" }).click();
  await dash.getByLabel("Name").fill("Test site");
  await dash.getByLabel("Domains").fill("localhost");
  await dash.getByRole("button", { name: "Add site" }).click();
  await dash.getByText("Put this before").waitFor();
  siteId = (await dash.locator("pre").textContent()).match(/data-site="([a-f0-9]+)"/)[1];

  // Visit it. Automation is what the tracker ignores, so hide it for this test.
  const context = await browser.newContext({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36", locale: "en-GB" });
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false }));
  const page = await context.newPage();
  const sent = [];
  page.on("request", (r) => r.url() === API + "/e" && sent.push(r.postData()));
  await context.route("https://github.com/**", (r) => r.fulfill({ body: "ok" }));
  await page.goto(`${SITE}/start?token=abc123#o=private-settings`);
  await page.waitForTimeout(600);
  await page.evaluate(() => history.pushState({}, "", "/tools/json?q=private-query"));
  await page.waitForTimeout(300);
  await page.evaluate(() => window.wakeline("tool_run"));
  await page.click("#out");
  await page.evaluate(() => history.pushState({}, "", "/v/quietriver"));
  await page.evaluate(() => scrollTo(0, 3000));
  await page.waitForTimeout(500);
  await page.goto("about:blank");
  await page.waitForTimeout(1000);

  const wire = sent.join("\n");
  for (const secret of ["abc123", "private-settings", "private-query", "secret-typed-text", "quietriver", "private/path"]) {
    assert(!wire.includes(secret), `"${secret}" left the browser`);
  }

  await dash.getByRole("link", { name: "Overview" }).click();
  await dash.getByRole("button", { name: "Today" }).click();
  await dash.getByRole("button", { name: /^Page views 3/ }).waitFor({ timeout: 10_000 });
  const token = await dash.evaluate(() => localStorage.getItem("wakeline.token"));
  const get = async (path) => (await fetch(`${API}/api/sites/${siteId}${path}`, { headers: { authorization: `Bearer ${token}` } })).json();
  const s = await get("/stats?range=today");
  assert.deepEqual({ visitors: s.totals.visitors, visits: s.totals.visits, views: s.totals.views, events: s.totals.events }, { visitors: 1, visits: 1, views: 3, events: 1 });
  assert.deepEqual(s.dims.page.map((r) => r.key).sort(), ["/start", "/tools/json", "/v/:id"]);
  assert.equal(s.dims.outbound[0]?.key, "GitHub");
  assert(s.totals.duration > 500, "time on screen was reported");
  assert((await get("/speed?range=7d")).overall.ttfb.samples === 1, "load timings were reported");

  // Accessibility on every report, both themes.
  for (const theme of ["light", "dark"]) {
    await dash.evaluate((t) => localStorage.setItem("wakeline.theme", t), theme);
    for (const tab of ["", "/journeys", "/funnels", "/speed", "/live", "/setup"]) {
      await dash.goto(`${DASH}/#/s/${siteId}${tab}`);
      await dash.reload();
      await dash.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page: dash }).analyze();
      assert.deepEqual(violations.map((v) => `${theme}${tab}: ${v.id} ${v.nodes[0].target}`), []);
    }
  }
  assert.deepEqual(problems, []);
  await browser.close();
  console.log("End to end: passed");
} finally {
  testSite.close();
  for (const c of children) try { process.kill(-c.pid); } catch {}
}
