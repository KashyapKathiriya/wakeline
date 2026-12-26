# Add Wakeline to a site

Nothing here has been applied to a live site. Read what is collected and the wording change first.

## What is collected

| Collected | Never collected |
| --- | --- |
| Page path, without `?query` or `#fragment` | Anything typed, pasted or uploaded |
| Referring host (not the full address) | File names, file contents, tool input or output |
| `utm_source`, `utm_campaign` | Cookies, device ids, stored IP addresses or user agent strings |
| Country; device, browser and system family | City or location |
| Time on screen, scroll depth, load timings | Full addresses of outbound links |
| Host of an outbound link, event names you send | |

A tool page's path says which tool was opened, including security tools.

## Any site

Host your own copy of the script (`apps/api/public/w.js`, built by `pnpm --filter @wakeline/tracker build`). The site then runs no code from another origin, and only needs to allow one connection.

```html
<script defer src="/wakeline.js" data-site="SITE_ID" data-api="https://wakeline.<you>.workers.dev"></script>
```

To load it from the collector instead, use the tag on the Setup tab and also allow the collector in `script-src`.

## TotumForge

The change is ready on the `wakeline-analytics` branch of totumforge-app, including the new Privacy wording. It does nothing until the build has both variables, so the script, the security policy and the wording turn on together.

1. Deploy Wakeline ([DEPLOY.md](DEPLOY.md)) and add TotumForge as a site with the domain `totumforge-app.vercel.app`.
2. In Vercel, add `NEXT_PUBLIC_WAKELINE_URL` (the collector) and `NEXT_PUBLIC_WAKELINE_SITE` (the id from the Setup tab) for Production.
3. Merge the branch into `main`.

To turn it off again, remove the variables and redeploy.

## Portfolio (GitHub Pages)

1. Copy `w.js` to `public/wakeline.js`.
2. In `src/app/layout.tsx`, add to `csp`:
   ```
   connect-src 'self' https://wakeline.<you>.workers.dev
   ```
3. In `<head>`, next to the policy:
   ```tsx
   {process.env.NODE_ENV === "production" && (
     <script defer src="/wakeline.js" data-site="SITE_ID" data-api="https://wakeline.<you>.workers.dev" />
   )}
   ```
4. Add a line to the site saying visits are counted without cookies.

## Sites with ids or tokens in their addresses

Both ends replace segments that look random (`/v/Xk9fQ2mLp7RtZa3b` becomes `/v/:id`). A token made of words would pass, so mask those routes by name:

```html
<script ... data-mask="/v/*,/h/*"></script>
```

Check each site's routes before adding the script. For Sentleaf, leave it off the page that shows a shared document: the person reading it is someone else's recipient.
