# Wakeline

Cookie-free analytics for your own sites: one small script, a collector on Cloudflare Workers, and a separate dashboard.

![Overview of one site, with demo data](docs/overview.png)

*The screenshots show made-up data from `pnpm --filter @wakeline/api seed`.*

- **Countries** on a map, ranked, and split day by day. Click one to see only its visitors.
- **Flow** from source to landing page to what the visit did.
- **All sites at once**, then each site: visitors, visits, views, bounce rate and time on screen, compared with the period before.
- **Click any row to filter** by page, source, country, device, browser or system.
- **Journeys** shows the first four pages of each visit and where people leave.
- **Funnels** counts how many visits reach each step in order.
- **Speed** reports Core Web Vitals from real visits, per page.
- **Live** view, dated notes on the chart, plain-language "what changed" lines, and an optional public dashboard per site.

![Visitors by country](docs/countries.png)

![Journeys](docs/journeys.png)

## How it fits together

```
your site ── w.js ──▶ apps/api (Hono, Workers, D1) ◀── apps/web (React, static)
```

| Folder | What it is |
| --- | --- |
| `packages/tracker` | The script, about 3 kB. No cookies, nothing written to storage. |
| `packages/shared` | The API's types and the path redaction that both ends run. |
| `apps/api` | Collector, dashboard API, hourly rollup. |
| `apps/web` | The dashboard. It talks to the API over CORS with a bearer token. |

## Run it locally

Needs Node 22.13 or newer and pnpm.

```sh
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm dev                              # API on :8787, dashboard on :5173
pnpm --filter @wakeline/api seed      # optional demo data, with the API running
```

Sign in with `local-dev-password`.

```sh
pnpm typecheck
pnpm test        # collector and queries, over SQLite
pnpm test:e2e    # real browser, real Worker runtime, accessibility checks
```

## More

- [Deploy it](docs/DEPLOY.md)
- [Add it to a site](docs/INTEGRATE.md), including the privacy wording
- [Design decisions and limits](docs/DESIGN.md)
