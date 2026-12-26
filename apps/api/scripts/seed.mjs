// Made-up traffic for local development. Never run this against a real database.
const DAY = 86_400_000;
let seed = 7;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = (weighted) => {
  let r = rand() * weighted.reduce((n, [, w]) => n + w, 0);
  return weighted.find(([, w]) => (r -= w) <= 0)?.[0] ?? weighted[0][0];
};
const q = (v) => (v === null ? "NULL" : typeof v === "number" ? v : `'${String(v).replaceAll("'", "''")}'`);
const rows = {};
const insert = (table, values) => (rows[table] ??= []).push(`(${values.map(q).join(",")})`);

const sites = [
  { id: "totumforge01", name: "TotumForge", domain: "totumforge-app.vercel.app,localhost", size: 46,
    pages: [["/", 40], ["/tools", 12], ["/tools/json-formatter", 14], ["/tools/pdf-merge", 11], ["/category/developer", 7], ["/tools/image-compressor", 8], ["/tools/qr-code-generator", 6], ["/pipelines", 3], ["/privacy", 2], ["/category/pdf-and-documents", 5]] },
  { id: "portfolio001", name: "Portfolio", domain: "kashyapkathiriya.github.io", size: 17, pages: [["/", 70], ["/projects/totumforge", 18], ["/projects/hookscope", 9]] },
  { id: "sentleaf0001", name: "Sentleaf", domain: "sentleaf.example", size: 6, pages: [["/", 40], ["/documents", 20], ["/v/:id", 35]] },
];
const now = Date.now();
const today = Math.floor(now / DAY) * DAY;
const DAYS = 60;
let n = 0;
for (const s of sites) {
  insert("sites", [s.id, s.name, s.domain, s.id === "totumforge01" ? 1 : 0, today - DAYS * DAY + sites.indexOf(s)]);
  for (let d = DAYS - 1; d >= 0; d--) {
    const start = today - d * DAY;
    const day = new Date(start).toISOString().slice(0, 10);
    const weekend = [0, 6].includes(new Date(start).getUTCDay());
    const growth = 0.55 + (1 - d / DAYS) * 0.7 + (d < 9 && s.id === "totumforge01" ? 0.45 : 0);
    const visits = Math.round(s.size * growth * (weekend ? 0.65 : 1) * (0.75 + rand() * 0.5));
    let person = 0;
    for (let v = 0; v < visits; v++) {
      let ts = start + Math.floor((0.15 + rand() * 0.8) * DAY);
      if (ts > now) ts = start + Math.floor(rand() * Math.max(now - start, 1));
      // About one visit in six is someone coming back the same day.
      if (rand() > 0.16) person = v;
      const visitor = `v${day}${s.id}${person}`, session = `s${++n}`;
      const source = pick([["", 40], ["Google", 24], ["GitHub", d < 9 ? 34 : 14], ["LinkedIn", 9], ["Reddit", 6], ["Hacker News", d < 9 ? 6 : 1]]);
      const country = pick([["IN", 34], ["US", 26], ["DE", 9], ["GB", 8], ["CA", 6], ["SG", 4], ["BR", 4], ["NL", 3]]);
      const device = pick([["Desktop", 68], ["Phone", 29], ["Tablet", 3]]);
      const os = device === "Desktop" ? pick([["Windows", 55], ["macOS", 30], ["Linux", 15]]) : pick([["Android", 62], ["iOS", 38]]);
      const browser = os === "iOS" ? "Safari" : pick([["Chrome", 66], ["Edge", 11], ["Firefox", 13], ["Safari", 6]]);
      const campaign = source === "LinkedIn" && rand() < 0.5 ? "launch-post" : "";
      let path = rand() < 0.7 ? s.pages[0][0] : pick(s.pages);
      const views = pick([[1, 44], [2, 27], [3, 16], [4, 8], [6, 5]]);
      for (let p = 0; p < views; p++) {
        const duration = Math.round(4000 + rand() ** 2 * 150_000);
        const slow = device === "Phone" ? 1.5 : 1;
        const first = p === 0;
        insert("hits", [s.id, day, `h${++n}`, ts, ts + duration, visitor, session, path, source, campaign, country, device, browser, os, duration, Math.round(30 + rand() * 70),
          first ? Math.round((700 + rand() ** 3 * 4200) * slow) : null, first ? Math.round(40 + rand() ** 4 * 420 * slow) : null,
          first ? Math.round(rand() ** 5 * 260) : null, first ? Math.round((500 + rand() ** 3 * 2500) * slow) : null, first ? Math.round(90 + rand() ** 3 * 700) : null]);
        if (path.startsWith("/tools/") && rand() < 0.62) insert("events", [s.id, day, `e${++n}`, ts + 2000, visitor, session, "tool_run", "", path]);
        if (rand() < 0.05) insert("events", [s.id, day, `e${++n}`, ts + 3000, visitor, session, "outbound", "GitHub", path]);
        ts += duration + 1500;
        let next = pick(s.pages);
        if (path === "/" && s.id === "totumforge01" && rand() < 0.5) next = pick([["/tools", 5], ["/tools/json-formatter", 3], ["/tools/pdf-merge", 3], ["/category/developer", 2]]);
        path = next;
      }
    }
  }
}
insert("funnels", ["funnel000001", "totumforge01", "Finds a tool and uses it", JSON.stringify([{ type: "page", value: "/" }, { type: "page", value: "/tools" }, { type: "page", value: "/tools/json-formatter" }, { type: "event", value: "tool_run" }])]);
insert("notes", ["note00000001", "totumforge01", new Date(today - 9 * DAY).toISOString().slice(0, 10), "Shared the launch post on GitHub"]);

for (const t of ["sites", "hits", "events", "sessions", "daily", "daily_dims", "funnels", "notes", "meta", "salts", "logins"]) console.log(`DELETE FROM ${t};`);
for (const [table, values] of Object.entries(rows)) {
  for (let i = 0; i < values.length; i += 300) console.log(`INSERT INTO ${table} VALUES\n${values.slice(i, i + 300).join(",\n")};`);
}
