# Deploy

About ten minutes, on Cloudflare's free plan. No card is needed. Commands work in PowerShell.

## 1. Collector

```sh
pnpm install
cd apps/api
pnpm exec wrangler login
pnpm exec wrangler d1 create wakeline
```

Copy the printed `database_id` into `wrangler.jsonc`, then:

```sh
pnpm run migrate
pnpm run deploy
```

Set the two secrets. Use a long password from your password manager. For the token secret, generate random text first.

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
pnpm exec wrangler secret put TOKEN_SECRET
pnpm exec wrangler secret put DASHBOARD_PASSWORD
```

Note the address it printed, such as `https://wakeline.<you>.workers.dev`.

## 2. Dashboard

In `apps/web`, create `.env.production.local` with that address:

```
VITE_API_URL=https://wakeline.<you>.workers.dev
```

```sh
cd ../web
pnpm build
pnpm --dir ../api exec wrangler pages deploy ../web/dist --project-name wakeline-dashboard
```

Any static host works too. On Vercel, set the root directory to `apps/web` and add `VITE_API_URL`.

## 3. Join them

In `apps/api/wrangler.jsonc`, set `DASHBOARD_ORIGINS` to the dashboard's address (scheme and host, no trailing slash), then run `pnpm run deploy` in `apps/api` again.

Open the dashboard, sign in, and add each site. The Setup tab gives you its script tag. See [INTEGRATE.md](INTEGRATE.md).

## Check it works

Open your site in a normal window, then the dashboard's Live tab. If nothing shows:

- The site's domain in Wakeline must match the address exactly (`www.` counts).
- Do Not Track, Global Privacy Control, an ad blocker or `wakeline.off` leave you out.
- The browser console shows a blocked content security policy if the site has one.

## Updating

`git pull`, `pnpm install`, then `pnpm run migrate` and `pnpm run deploy` in `apps/api`, and rebuild the dashboard. If the script changed, copy the new `apps/api/public/w.js` to any site that hosts its own copy.
