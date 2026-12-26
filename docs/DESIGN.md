# Design

## Look

The dashboard leads with a sentence that says what happened, in Literata, on one white sheet beside the list of sites. Interface text is Onest, code and paths Fira Code. Teal is the one accent; charts use five series colours, checked for colour-blind separation in both themes, and a source keeps its colour while filters change its rank.

The map is a grid of dots, each tagged with its country, drawn once by `pnpm --filter @wakeline/web world` from Natural Earth data (public domain). The output is committed, so the dashboard loads nothing from another site.

## Counting without cookies

A visitor is `HMAC(salt of the day, site, IP, user agent)`. The salt is random, kept in the database and deleted within two days, after which the hashes cannot be recomputed from an address.

What this costs:

- **Visitors over several days are a sum of daily visitors.** Returning users and retention cannot be measured, and the dashboard says so.
- People behind one address with the same browser count as one. One person on two networks counts as two.
- A visit running past midnight UTC is carried over by also trying yesterday's salt.
- The hash is per site, so nobody is followed from one of your sites to another.

The alternative, a cookie or stored id, would give retention at the price of a consent banner and a weaker promise.

## Why Workers and D1

A collector is woken constantly. A serverless Postgres that bills compute time would stay awake: 0.25 CU all month is about 180 CU-hours, more than Neon's free 100. D1 has no compute hours. Its free limits are 100,000 rows written and 5 million read a day.

So the schema is built around rows written:

- Tables are `WITHOUT ROWID` with no secondary index, so an insert is one row.
- A page view costs about four writes (view, open visit, leaving, open visit). That is very roughly 20,000 views a day before the limit, less with long visits, which also ping once a minute.
- One lookup table of open visits keeps ingest to primary key reads.

## Raw rows and rollups

Single views are kept 30 days. An hourly job turns each finished day into totals and the top 100 values of each dimension, then deletes the raw rows. Live queries and the rollup share one piece of SQL, and a test checks that a range reads the same before and after. Days are not rolled up until 01:00 UTC, so late "leaving" beacons still land.

The consequence: filters, journeys, funnels and speed reach back 30 days.

## Privacy and abuse

- The path is redacted twice, in the browser and again in the collector.
- `fetch` in CORS mode, not `sendBeacon`: under `Referrer-Policy: no-referrer` a beacon arrives with `Origin: null`.
- The collector answers 204 whatever happens, checks the origin against the site's domains, caps a visit at 500 views and limits the body to 2 kB.
- A view can only be updated by the visitor hash that created it.
- **The origin check stops other websites, not scripts.** Anyone can forge a request and inflate a count. That is true of client-side analytics generally.
- Bot filtering is by user agent, `navigator.webdriver` and a missing `Accept-Language`. A bot that imitates a browser gets through.

## Dashboard sign-in

One owner, so one password. It returns a signed token that lasts 14 days, sent as a bearer header because the two halves live on different origins. Ten wrong guesses lock sign-in for 15 minutes. Changing the password signs everyone out. A private site and a missing one give the same answer.

## Limits

- Days are UTC.
- The dashboard rereads today's raw rows every minute while it is visible. With heavy traffic and a tab left open all day, the 5 million daily reads would be the first limit to hit.
- INP is the slowest interaction seen, which matches the standard on pages with few interactions.
- Tests run the queries on Node's SQLite, and the end-to-end test runs them on the Workers runtime. Neither is production D1.
