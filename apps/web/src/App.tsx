import { FILTERS, RANGES, type FilterKey, type Filters, type Overview as Sites, type Range, type Site } from "@wakeline/shared";
import { useEffect, useState, type FormEvent } from "react";
import { request, session, useData } from "./api.ts";
import { WorldMap } from "./components/WorldMap.tsx";
import { Empty, Mark, Problem, Skeleton } from "./components/ui.tsx";
import { href, TABS, useRoute, type Tab } from "./route.ts";
import { Funnels } from "./views/Funnels.tsx";
import { Home } from "./views/Home.tsx";
import { Journeys } from "./views/Journeys.tsx";
import { Live } from "./views/Live.tsx";
import { Overview } from "./views/Overview.tsx";
import { Setup } from "./views/Setup.tsx";
import { Speed } from "./views/Speed.tsx";

const TAB_LABEL: Record<Tab, string> = { overview: "Overview", journeys: "Journeys", funnels: "Funnels", speed: "Speed", live: "Live", setup: "Setup" };

type Theme = "light" | "dark";
const systemTheme = (): Theme => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

function SignIn({ onDone }: { onDone: () => void }) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      const { token } = await request<{ token: string }>("/api/login", "POST", { password: new FormData(e.currentTarget).get("password") });
      session.set(token);
      onDone();
    } catch (err) { setProblem((err as Error).message); setBusy(false); }
  }
  return (
    <main className="signin">
      <div className="art" aria-hidden="true"><WorldMap values={[]} pulse={["US", "BR", "DE", "IN", "AU"]} /></div>
      <form onSubmit={submit} className="stack">
        <Mark size={44} />
        <h1>Wakeline</h1>
        <p>See who passed through your sites, without following them around.</p>
        <label>Password<input type="password" name="password" autoComplete="current-password" required autoFocus /></label>
        {problem && <Problem message={problem} />}
        <button type="submit" className="primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}

export function App() {
  const route = useRoute();
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem("wakeline.theme") as Theme | null) ?? systemTheme());
  const [version, setVersion] = useState(0);
  const { data, error, reload } = useData<{ owner: boolean; sites: Site[] }>(`/api/sites?v=${version}`);
  const refresh = () => setVersion((v) => v + 1);
  const live = useData<Sites>(data && data.sites.length ? "/api/overview?range=today" : null, 30_000);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  const asked = route.params.get("range") ?? "7d";
  const range: Range = Object.hasOwn(RANGES, asked) ? (asked as Range) : "7d";
  const filters: Filters = {};
  for (const f of FILTERS) { const v = route.params.get(f); if (v) filters[f] = v; }

  const base = route.view === "site" ? `s/${route.site}${route.tab === "overview" ? "" : `/${route.tab}`}` : "";
  const go = (change: Record<string, string | undefined>) => {
    const params = new URLSearchParams(route.params);
    for (const [k, v] of Object.entries(change)) if (v === undefined) params.delete(k); else params.set(k, v);
    location.hash = href(base, params);
  };

  const owner = data?.owner ?? false;
  const signedOutWithNothing = data && !owner && data.sites.length === 0;
  if (route.view === "signin" || signedOutWithNothing) {
    return <SignIn onDone={() => { refresh(); location.hash = "#/"; }} />;
  }
  const site = data?.sites.find((s) => s.id === route.site);
  const keep = new URLSearchParams({ range });
  const here = (id: string) => live.data?.sites.find((s) => s.id === id)?.live ?? 0;

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <header className="side">
        <a className="brand" href="#/"><Mark />Wakeline</a>
        <nav aria-label="Sites">
          <a href={href("", keep)} aria-current={route.view === "home" ? "page" : undefined}>All sites</a>
          {data?.sites.map((s) => (
            <a key={s.id} href={href(`s/${s.id}`, keep)} aria-current={route.site === s.id ? "true" : undefined}>
              {s.name}{here(s.id) > 0 && <em>{here(s.id)} now</em>}
            </a>
          ))}
        </nav>
        {site && route.view === "site" && (
          <div className="reports">
            <p aria-hidden="true">{site.name}</p>
            <nav aria-label="Reports">
              {TABS.filter((t) => t !== "setup" || owner).map((t) => (
                <a key={t} href={href(`s/${site.id}${t === "overview" ? "" : `/${t}`}`, keep)} aria-current={t === route.tab ? "page" : undefined}>{TAB_LABEL[t]}</a>
              ))}
            </nav>
          </div>
        )}
        <div className="end">
          <button type="button" className="quiet" onClick={() => { const next = theme === "dark" ? "light" : "dark"; localStorage.setItem("wakeline.theme", next); setTheme(next); }}>
            {theme === "dark" ? "Light theme" : "Dark theme"}
          </button>
          {owner ? <button type="button" className="quiet" onClick={() => { session.set(""); refresh(); location.hash = "#/signin"; }}>Sign out</button>
            : <a className="quiet" href="#/signin">Sign in</a>}
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <div className="sheet" key={`${route.site}/${route.tab}/${route.view}`}>
          {error && <Problem message={error} retry={reload} />}
          {!data && !error && <Skeleton />}
          {data && route.view === "home" && <Home range={range} onRange={(r) => go({ range: r })} owner={owner} onAdded={(id) => { refresh(); location.hash = href(`s/${id}/setup`); }} />}
          {data && route.view === "site" && !site && <section className="block"><Empty title="No such site">It may be private. Sign in to check.</Empty></section>}
          {site && route.view === "site" && (
            <>
              <div className="crumb">
                <a href={`https://${site.domains[0]}`} rel="noreferrer" target="_blank">{site.domains[0]}</a>{site.public && <span>Public</span>}
              </div>
              {route.tab === "overview" && <Overview site={site.id} name={site.name} range={range} filters={filters} owner={owner} onRange={(r) => go({ range: r })} onFilter={(k: FilterKey, v) => go({ [k]: v })} />}
              {route.tab === "journeys" && <Journeys site={site.id} range={range} onRange={(r) => go({ range: r })} />}
              {route.tab === "funnels" && <Funnels site={site.id} range={range} owner={owner} onRange={(r) => go({ range: r })} />}
              {route.tab === "speed" && <Speed site={site.id} range={range} onRange={(r) => go({ range: r })} />}
              {route.tab === "live" && <Live site={site.id} name={site.name} />}
              {route.tab === "setup" && owner && <Setup site={site} onChanged={refresh} onDeleted={() => { refresh(); location.hash = "#/"; }} />}
            </>
          )}
          <footer className="foot">No cookies. No stored addresses. Visitor counts are per day, by design.</footer>
        </div>
      </main>
    </div>
  );
}
