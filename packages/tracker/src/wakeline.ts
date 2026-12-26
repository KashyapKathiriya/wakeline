/* Wakeline tracker. No cookies and nothing written to storage.
 * Reads the path (never the query or the fragment), the referring site's host name,
 * utm_source and utm_campaign, and timing numbers. It never reads form fields, text or files.
 *
 * <script defer src="/w.js" data-site="ID" data-api="https://collector.example"></script>
 */
import { cleanPath } from "../../shared/src/redact.ts";

(() => {
  const script = document.currentScript as HTMLScriptElement | null;
  const site = script?.dataset.site;
  if (!script || !site) return;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  const optedOut = () => {
    try { return localStorage.getItem("wakeline.off") === "1"; } catch { return false; }
  };
  if (nav.webdriver || nav.globalPrivacyControl || nav.doNotTrack === "1" || optedOut()) return;

  const endpoint = new URL("/e", script.dataset.api || script.src).href;
  const masks = (script.dataset.mask || "").split(",").map((m) => m.trim()).filter(Boolean);

  // fetch in CORS mode, not sendBeacon: under `Referrer-Policy: no-referrer` a beacon
  // arrives with `Origin: null`, and the collector checks the origin.
  const send = (body: Record<string, unknown>) => {
    void fetch(endpoint, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      keepalive: true,
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ s: site, ...body }),
    }).catch(() => {});
  };

  const newId = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join("");

  let id = "";
  let path = "";
  let visibleSince = 0;
  let visible = 0;
  let scroll = 0;
  let pings = 0;
  // Vitals describe the page load, so only the first view carries them.
  let firstView = true;
  const vitals: Record<string, number> = {};

  const measure = () => {
    if (visibleSince) {
      visible += performance.now() - visibleSince;
      visibleSince = performance.now();
    }
    const doc = document.documentElement;
    const reach = Math.round(((scrollY + innerHeight) / Math.max(doc.scrollHeight, 1)) * 100);
    scroll = Math.max(scroll, Math.min(100, reach));
  };

  const report = (t: "end" | "ping") => {
    if (!id) return;
    measure();
    send({ t, id, d: Math.round(visible), sc: scroll, v: firstView ? vitals : undefined });
  };

  const view = (referrer: string) => {
    const next = cleanPath(location.pathname, masks);
    if (next === path) return;
    if (id) { report("end"); firstView = false; }
    path = next;
    id = newId();
    visible = 0;
    scroll = 0;
    pings = 0;
    visibleSince = document.visibilityState === "visible" ? performance.now() : 0;
    const query = new URLSearchParams(location.search);
    let ref = "";
    try {
      const host = referrer && new URL(referrer).host;
      if (host && host !== location.host) ref = host;
    } catch { /* not a URL */ }
    send({ t: "view", id, p: path, r: ref, us: query.get("utm_source") || undefined, uc: query.get("utm_campaign") || undefined });
  };

  const event = (name: string, label?: string) => {
    send({ t: "event", id: newId(), n: name, l: label, p: path });
  };

  const observe = (type: string, each: (entry: any) => void, extra: object = {}) => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(each)).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    } catch { /* unsupported in this browser */ }
  };
  const start = () => {
    const timing = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (timing) vitals.ttfb = Math.round(timing.responseStart);
    observe("paint", (e) => { if (e.name === "first-contentful-paint") vitals.fcp = Math.round(e.startTime); });
    observe("largest-contentful-paint", (e) => { vitals.lcp = Math.round(e.startTime); });
    let cls = 0, windowValue = 0, windowStart = 0, last = 0;
    observe("layout-shift", (e) => {
      if (e.hadRecentInput) return;
      if (e.startTime - last > 1000 || e.startTime - windowStart > 5000) { windowValue = 0; windowStart = e.startTime; }
      last = e.startTime;
      windowValue += e.value;
      cls = Math.max(cls, windowValue);
      vitals.cls = Math.round(cls * 1000);
    });
    // The slowest interaction, which matches INP for pages with fewer than 50 of them.
    observe("event", (e) => { if (e.interactionId) vitals.inp = Math.max(vitals.inp || 0, Math.round(e.duration)); }, { durationThreshold: 40 });

    view(document.referrer);

    for (const method of ["pushState", "replaceState"] as const) {
      const original = history[method];
      history[method] = function (this: History, ...args) {
        original.apply(this, args);
        view("");
      };
    }
    addEventListener("popstate", () => view(""));
    addEventListener("scroll", measure, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        report("end");
        visibleSince = 0;
      } else visibleSince = performance.now();
    });
    setInterval(() => {
      if (document.visibilityState === "visible" && pings < 30) { pings++; report("ping"); }
    }, 60_000);
    // Only the host of an outside link, never its path.
    document.addEventListener("click", (e) => {
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (link && /^https?:$/.test(link.protocol) && link.host !== location.host) event("outbound", link.host);
    }, true);

    (window as unknown as { wakeline: (name: string) => void }).wakeline = (name) => event(String(name));
  };

  // A page that the browser loads ahead of time has not been seen yet.
  if ((document as Document & { prerendering?: boolean }).prerendering) {
    document.addEventListener("prerenderingchange", start, { once: true });
  } else start();
})();
