const BOT = /bot|crawl|spider|slurp|preview|fetch|monitor|uptime|lighthouse|pagespeed|headless|phantom|selenium|playwright|puppeteer|curl|wget|python|java\/|go-http|node|axios|facebookexternalhit|embedly|whatsapp|telegram|discord|skype/i;

export const isBot = (ua: string) => ua.length < 20 || BOT.test(ua) || !/^Mozilla\/|^Opera\//.test(ua);

/** Coarse on purpose: a family name, no versions, nothing that helps fingerprint. */
export function describe(ua: string) {
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows"
    : /CrOS/.test(ua) ? "ChromeOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Other";
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\/|FxiOS/.test(ua) ? "Firefox"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other";
  const device = /iPad|Tablet|Android(?!.*Mobile)/.test(ua) ? "Tablet" : /Mobi|iPhone|iPod/.test(ua) ? "Phone" : "Desktop";
  return { os, browser, device };
}

const SOURCES: [RegExp, string][] = [
  [/(^|\.)google\./, "Google"], [/(^|\.)bing\.com$/, "Bing"], [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)github\.com$/, "GitHub"], [/(^|\.)linkedin\.com$|^lnkd\.in$/, "LinkedIn"], [/(^|\.)reddit\.com$/, "Reddit"],
  [/^t\.co$|(^|\.)x\.com$|(^|\.)twitter\.com$/, "X"], [/^news\.ycombinator\.com$/, "Hacker News"],
  [/(^|\.)youtube\.com$/, "YouTube"], [/(^|\.)chatgpt\.com$/, "ChatGPT"], [/(^|\.)claude\.ai$/, "Claude"],
  [/(^|\.)perplexity\.ai$/, "Perplexity"],
];

export function sourceName(host: string): string {
  const clean = host.toLowerCase().replace(/^www\./, "").replace(/:\d+$/, "");
  if (!/^[a-z0-9.-]{1,100}$/.test(clean)) return "";
  return SOURCES.find(([pattern]) => pattern.test(clean))?.[1] ?? clean;
}
