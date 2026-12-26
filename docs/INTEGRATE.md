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

1. Copy `w.js` to `public/wakeline.js`.
2. In `next.config.ts`, add the collector to `connect-src` only:
   ```ts
   `connect-src 'self' blob: data: https://wakeline.<you>.workers.dev${isDev ? " ws:" : ""}`,
   ```
3. In `src/app/layout.tsx`, inside `<head>`, add the tag above.
4. Optional: call `window.wakeline?.("tool_run")` where a run succeeds. Send the name only, never input.
5. Change the Privacy page (below) **in the same commit**, and check the README and home page for claims of no tracking.

Its browser tests fail on any request to another site. They still pass, because the script ignores automated browsers.

Shared settings live after `#`, which the script never reads.

### Privacy page wording

The page now says "There is no account and no tracking" and "The site sets no cookies and runs no analytics or advertising scripts". Both stop being true.

Replace the lead with:

> Your files and text are processed on your device. There is no account, no cookies and no advertising.

Replace the "Cookies and analytics" section with:

> **Visit statistics**
>
> The site sets no cookies and runs no advertising. It counts visits with Wakeline, which its author runs. For each page it records the address without anything after `?` or `#`, the site that referred you, any campaign label in the link, your country, your kind of device, browser and system, how long the page was on screen, how far you scrolled, how fast it loaded, and the site an outside link led to. It does not read what you type, your files or their names.
>
> Your IP address is not stored. It is used to make a code for the day, with a random key that is deleted within two days, so visits on different days cannot be linked. Single visits are deleted after 30 days; totals are kept. Cloudflare processes this data. If your browser sends Do Not Track or Global Privacy Control, you are not counted.

This is a plain description, not legal advice.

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
