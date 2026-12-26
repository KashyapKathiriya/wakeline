import type { Site } from "@wakeline/shared";
import { useState, type FormEvent } from "react";
import { API, request } from "../api.ts";
import { Problem } from "../components/ui.tsx";

export function SiteForm({ site, onSaved }: { site?: Site; onSaved: (site: Site) => void }) {
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      const body = { name: form.get("name"), domains: String(form.get("domains")).split(/[\s,]+/).filter(Boolean), public: form.get("public") === "on" };
      const result = await request<Site>(site ? `/api/sites/${site.id}` : "/api/sites", site ? "PATCH" : "POST", body);
      setProblem(""); setSaved(true); onSaved(result);
    } catch (err) { setProblem((err as Error).message); }
  }
  return (
    <form className="stack" onSubmit={save} onChange={() => setSaved(false)}>
      <label>Name<input name="name" defaultValue={site?.name} placeholder="TotumForge" required maxLength={60} /></label>
      <label>Domains<input name="domains" defaultValue={site?.domains.join(", ")} placeholder="totumforge-app.vercel.app" required />
        <small>Only visits from these are counted. Separate several with commas.</small></label>
      <label className="check"><input type="checkbox" name="public" defaultChecked={site?.public} />
        <span>Public dashboard<small>Anyone with the address can read this site's numbers. They cannot change anything.</small></span></label>
      {problem && <Problem message={problem} />}
      <div className="actions">
        <button type="submit" className="primary">{site ? "Save" : "Add site"}</button>
        {saved && site && <span role="status" className="hint">Saved</span>}
      </div>
    </form>
  );
}

export function Setup({ site, onChanged, onDeleted }: { site: Site; onChanged: () => void; onDeleted: () => void }) {
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState("");
  const snippet = `<script defer src="${API}/w.js" data-site="${site.id}"></script>`;
  return (
    <>
      <div className="hero"><h1 className="headline">One line starts counting <em>{site.name}</em>.</h1></div>
      <section className="block">
        <header><h2>Add the script</h2></header>
        <p className="hint">Put this before <code>&lt;/head&gt;</code> on every page of the site.</p>
        <div className="code">
          <pre tabIndex={0} aria-label="Script tag"><code>{snippet}</code></pre>
          <button type="button" onClick={async () => { await navigator.clipboard.writeText(snippet); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
        </div>
        <dl className="facts">
          <div><dt>Count an action</dt><dd><code>window.wakeline?.("tool_run")</code></dd></div>
          <div><dt>Hide ids in paths</dt><dd><code>data-mask="/v/*,/h/*"</code></dd></div>
          <div><dt>Leave yourself out</dt><dd><code>localStorage.setItem("wakeline.off", "1")</code></dd></div>
          <div><dt>Strict content policy</dt><dd>Allow <code>{API}</code> in <code>script-src</code> and <code>connect-src</code>.</dd></div>
        </dl>
      </section>
      <section className="block">
        <header><h2>What is collected</h2></header>
        <p className="prose">The page path without its query or fragment, the referring host, <code>utm_source</code> and <code>utm_campaign</code>, the country, the device, browser and system family, time on screen, scroll depth, load timings, outbound link hosts and the event names you send. No cookies, no stored addresses, nothing typed into the page. Visitors who send Do Not Track or Global Privacy Control are not counted.</p>
      </section>
      <section className="block"><header><h2>Site details</h2></header><SiteForm site={site} onSaved={onChanged} /></section>
      <section className="block danger">
        <header><h2>Delete this site</h2></header>
        <p className="hint">This erases all of its data. To confirm, type <b>{site.name}</b>.</p>
        <div className="inline">
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type the site name to confirm" />
          <button type="button" disabled={confirm !== site.name} onClick={async () => { await request(`/api/sites/${site.id}`, "DELETE"); onDeleted(); }}>Delete for good</button>
        </div>
      </section>
    </>
  );
}
