#!/usr/bin/env node
// Weekly SEO report (run by .github/workflows/seo-weekly.yml after `npm run build`).
// Reads the built site in _site/ and writes a markdown report. It never commits
// anything. Node built-ins only (no Google client libraries).
//
//   node scripts/seo/weekly-report.mjs [--out report.md] [--skip-links] [--max-links N]
//
// Env:
//   GSC_SA_JSON            service-account JSON for the Search Console section
//                          (never printed; section is skipped when unset)
//   GSC_SITE_URL           Search Console property (default tries
//                          https://dailyinsightdesk.com/ then sc-domain:dailyinsightdesk.com)
//   SEO_REPORT_FILE        same as --out
//   SEO_MAX_LINKS          cap on external links to check (handy for local runs)
//
// Sections never abort the report: each one catches its own errors.
import { createSign } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SITE_DIR, SITE_URL, loadVercel, readPages, sitemapPaths } from "./lib.mjs";

const argv = process.argv.slice(2);
const argValue = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const OUT = argValue("--out") || process.env.SEO_REPORT_FILE || "seo-weekly-report.md";
const MAX_LINKS = Number(argValue("--max-links") || process.env.SEO_MAX_LINKS || 0) || Infinity;
const SKIP_LINKS = argv.includes("--skip-links");

const BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SITE_HOST = new URL(SITE_URL).hostname;

const esc = (text) => String(text).replace(/\|/g, "\\|").replace(/\n/g, " ");
const table = (head, rows) => [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(esc).join(" | ")} |`)].join("\n");

// ---------------------------------------------------------------- orphans

function hrefsOf(html) {
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
  return [...body.matchAll(/<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => (m[1] ?? m[2] ?? "").trim());
}

function normalizeInternal(href, fromPath) {
  if (!href || /^(mailto:|tel:|javascript:|#)/i.test(href)) return null;
  let url;
  try { url = new URL(href, SITE_URL + fromPath); } catch { return null; }
  if (url.hostname.replace(/^www\./, "") !== SITE_HOST) return null;
  let path = decodeURI(url.pathname);
  if (!/\.[A-Za-z0-9]+$/.test(path) && !path.endsWith("/")) path += "/";
  return path;
}

function orphanSection(pages) {
  const inbound = new Map();
  for (const page of pages) {
    for (const href of hrefsOf(page.html)) {
      const target = normalizeInternal(href, page.urlPath);
      if (!target || target === page.urlPath) continue;
      if (!inbound.has(target)) inbound.set(target, new Set());
      inbound.get(target).add(page.urlPath);
    }
  }
  const listed = new Set(sitemapPaths());
  const candidates = pages.filter((p) => !p.noindex && (p.isArticle || p.isStory) && (!listed.size || listed.has(p.urlPath)));
  const orphans = candidates.filter((p) => !inbound.has(p.urlPath));
  const lines = ["## Orphan pages", ""];
  lines.push(`Indexable articles and stories (in the sitemap) that no other page links to with an internal \`<a href>\`. Checked ${candidates.length} pages.`, "");
  if (!orphans.length) lines.push("None. Every article and story has at least one inbound internal link.");
  else lines.push(table(["Page", "Type"], orphans.map((p) => [p.urlPath, p.isStory ? "story" : "article"])));
  return { text: lines.join("\n"), count: orphans.length };
}

// ---------------------------------------------------------- Search Console

const b64url = (input) => Buffer.from(input).toString("base64url");

function loadServiceAccount(raw) {
  let text = raw.trim();
  if (!text.startsWith("{")) text = Buffer.from(text, "base64").toString("utf8");
  const json = JSON.parse(text);
  if (!json.client_email || !json.private_key) throw new Error("service account JSON is missing client_email/private_key");
  return json;
}

async function accessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    aud: sa.token_uri || "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const jwt = `${header}.${claims}.${signer.sign(sa.private_key).toString("base64url")}`;
  const response = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error(`token request failed: HTTP ${response.status} ${data.error || ""}`.trim());
  return data.access_token;
}

async function gscQuery(token, property, body) {
  const rows = [];
  for (let startRow = 0; ; startRow += 25000) {
    const response = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, rowLimit: 25000, startRow }),
      signal: AbortSignal.timeout(60000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(`Search Console API HTTP ${response.status}: ${data.error?.message || "error"}`);
      err.status = response.status;
      throw err;
    }
    rows.push(...(data.rows || []));
    if ((data.rows || []).length < 25000 || rows.length >= 100000) break;
  }
  return rows;
}

const isoDay = (date) => date.toISOString().slice(0, 10);
const pagePath = (url) => { try { return decodeURI(new URL(url).pathname); } catch { return url; } };
const pct = (value) => `${(value * 100).toFixed(1)}%`;

async function searchConsoleSection() {
  const lines = ["## Search Console", ""];
  const raw = process.env.GSC_SA_JSON;
  if (!raw) {
    lines.push("Skipped: `GSC_SA_JSON` is not set, so Search Console data was not requested.");
    return { text: lines.join("\n") };
  }
  try {
    const sa = loadServiceAccount(raw);
    const token = await accessToken(sa);
    // Search Console data lags by ~2 days: end the current window 3 days ago.
    const end = new Date(Date.now() - 3 * 86400000);
    const curStart = new Date(end.getTime() - 27 * 86400000);
    const prevEnd = new Date(curStart.getTime() - 86400000);
    const prevStart = new Date(prevEnd.getTime() - 27 * 86400000);
    const windows = { current: [isoDay(curStart), isoDay(end)], previous: [isoDay(prevStart), isoDay(prevEnd)] };

    const candidates = process.env.GSC_SITE_URL ? [process.env.GSC_SITE_URL] : [`${SITE_URL}/`, `sc-domain:${SITE_HOST}`];
    let property = null, pageRows = null, lastError = null;
    for (const candidate of candidates) {
      try {
        pageRows = {
          current: await gscQuery(token, candidate, { startDate: windows.current[0], endDate: windows.current[1], dimensions: ["page"] }),
          previous: await gscQuery(token, candidate, { startDate: windows.previous[0], endDate: windows.previous[1], dimensions: ["page"] }),
        };
        property = candidate;
        break;
      } catch (error) { lastError = error; }
    }
    if (!property) throw lastError || new Error("no Search Console property worked");
    const pageQueryRows = await gscQuery(token, property, { startDate: windows.current[0], endDate: windows.current[1], dimensions: ["page", "query"] });

    lines.push(`Property \`${property}\`. Current window ${windows.current[0]} → ${windows.current[1]} (28 days) vs previous ${windows.previous[0]} → ${windows.previous[1]}.`, "");

    const cur = new Map(pageRows.current.map((r) => [r.keys[0], r]));
    const prev = new Map(pageRows.previous.map((r) => [r.keys[0], r]));

    const drops = [];
    for (const [url, p] of prev) {
      if (p.clicks < 5) continue;
      const c = cur.get(url);
      const clicks = c ? c.clicks : 0;
      if (clicks <= p.clicks * 0.5) drops.push({ url, prev: p.clicks, cur: clicks, change: (clicks - p.clicks) / p.clicks });
    }
    drops.sort((a, b) => a.change - b.change || b.prev - a.prev);
    lines.push("### Pages with traffic drops", "", "Clicks down ≥ 50% with ≥ 5 clicks in the previous window.", "");
    lines.push(drops.length ? table(["Page", "Previous clicks", "Current clicks", "Change"], drops.map((d) => [pagePath(d.url), d.prev, d.cur, pct(d.change)])) : "None.", "");

    const lowCtr = [...cur].map(([url, r]) => ({ url, impressions: r.impressions, clicks: r.clicks, ctr: r.impressions ? r.clicks / r.impressions : 0, position: r.position }))
      .filter((r) => r.impressions >= 100 && r.ctr < 0.01).sort((a, b) => b.impressions - a.impressions);
    lines.push("### High impressions, low CTR", "", "≥ 100 impressions and CTR < 1% in the current window: rewrite the title and meta description first.", "");
    lines.push(lowCtr.length ? table(["Page", "Impressions", "Clicks", "CTR", "Avg position"], lowCtr.map((r) => [pagePath(r.url), r.impressions, r.clicks, pct(r.ctr), r.position.toFixed(1)])) : "None.", "");

    const byQuery = new Map();
    for (const row of pageQueryRows) {
      const [url, query] = row.keys;
      if (!row.impressions) continue;
      if (!byQuery.has(query)) byQuery.set(query, []);
      byQuery.get(query).push({ url, impressions: row.impressions, clicks: row.clicks, position: row.position });
    }
    const cannibal = [...byQuery].filter(([, list]) => new Set(list.map((l) => l.url)).size >= 2)
      .map(([query, list]) => ({ query, list: list.sort((a, b) => b.impressions - a.impressions), total: list.reduce((s, l) => s + l.impressions, 0) }))
      .sort((a, b) => b.total - a.total);
    lines.push("### Cannibalization", "", "Queries for which two or more pages of this site each received impressions (current window). Top 40 by total impressions.", "");
    lines.push(cannibal.length
      ? table(["Query", "Pages (impressions, clicks, avg pos)", "Total impressions"], cannibal.slice(0, 40).map((c) => [c.query, c.list.map((l) => `${pagePath(l.url)} (${l.impressions}, ${l.clicks}, ${l.position.toFixed(1)})`).join("<br>"), c.total]))
      : "None.");
    if (cannibal.length > 40) lines.push("", `${cannibal.length - 40} more queries not shown.`);
    return { text: lines.join("\n") };
  } catch (error) {
    // Error text comes from our own messages / Google responses, never from the secret.
    lines.push(`Could not read Search Console data: ${String(error.message).slice(0, 300)}`);
    return { text: lines.join("\n") };
  }
}

// --------------------------------------------------------- external links

const SOCIAL_HOSTS = /(^|\.)(facebook\.com|instagram\.com|twitter\.com|x\.com|pinterest\.[a-z.]+|linkedin\.com|tiktok\.com|wa\.me|whatsapp\.com|t\.me|telegram\.me|threads\.net|bsky\.app)$/i;

function isSocialOrShare(url) {
  if (SOCIAL_HOSTS.test(url.hostname)) return true;
  if (/(^|\.)reddit\.com$/i.test(url.hostname) && /\/submit/.test(url.pathname)) return true;
  return false;
}

function collectExternalLinks(pages) {
  const links = new Map();
  for (const page of pages.filter((p) => p.isArticle)) {
    for (const href of hrefsOf(page.html)) {
      if (!/^https?:\/\//i.test(href)) continue;
      let url;
      try { url = new URL(href.replace(/&amp;/g, "&")); } catch { continue; }
      if (url.hostname.replace(/^www\./, "") === SITE_HOST) continue;
      if (isSocialOrShare(url)) continue;
      const key = url.href;
      if (!links.has(key)) links.set(key, new Set());
      links.get(key).add(page.urlPath);
    }
  }
  return links;
}

const DNS_CODES = new Set(["ENOTFOUND", "EAI_AGAIN", "EAI_NODATA", "ENODATA"]);

async function probe(url, method) {
  const response = await fetch(url, {
    method,
    redirect: "follow",
    headers: { "User-Agent": BROWSER_UA, Accept: "text/html,application/xhtml+xml,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(15000),
  });
  if (method === "GET") response.body?.cancel().catch(() => {});
  return response;
}

function errorKind(error) {
  const code = error?.cause?.code || error?.code || "";
  if (error?.name === "TimeoutError" || error?.name === "AbortError" || /UND_ERR_(CONNECT_)?TIMEOUT|ETIMEDOUT/.test(code)) return { kind: "unknown", detail: "timeout" };
  if (DNS_CODES.has(code)) return { kind: "broken", detail: `DNS failure (${code})` };
  return { kind: "unknown", detail: `connection error (${code || error?.message || "unknown"})` };
}

function classifyStatus(status) {
  if (status >= 200 && status < 400) return { kind: "ok", detail: `HTTP ${status}` };
  if (status === 404 || status === 410) return { kind: "broken", detail: `HTTP ${status}` };
  if (status >= 500) return { kind: "broken", detail: `HTTP ${status}` };
  // 401/403/405/429 (and other 4xx) are typical bot blocks on affiliate networks.
  return { kind: "unknown", detail: `HTTP ${status} (likely bot protection)` };
}

async function checkLink(url) {
  let result;
  let headResult = null;
  let finalUrl = url;
  try {
    const head = await probe(url, "HEAD");
    finalUrl = head.url || url;
    headResult = classifyStatus(head.status);
    result = headResult;
    if (result.kind !== "ok") throw Object.assign(new Error("fallback"), { fallback: true });
  } catch (headError) {
    try {
      const get = await probe(url, "GET");
      finalUrl = get.url || url;
      result = classifyStatus(get.status);
    } catch (getError) {
      result = errorKind(getError);
      // Both HEAD and GET failed: keep the HTTP status from HEAD if GET only hit a generic connection error.
      if (headError.fallback && headResult && result.kind === "unknown" && !/timeout/.test(result.detail)) {
        result = headResult;
      }
    }
  }
  if (result.kind === "ok") {
    try {
      const from = new URL(url), to = new URL(finalUrl);
      if (from.hostname !== to.hostname && to.pathname === "/" && from.pathname !== "/") {
        result = { kind: "unknown", detail: `redirects to the homepage of ${to.hostname} (offer may be paused)` };
      }
    } catch { /* ignore */ }
  }
  return { url, finalUrl, ...result };
}

async function runPool(items, limit, perHost, worker) {
  const queue = [...items];
  const active = new Map();
  const results = [];
  const hostOf = (item) => { try { return new URL(item).hostname; } catch { return ""; } };
  await new Promise((resolve) => {
    let running = 0;
    const next = () => {
      while (running < limit) {
        const index = queue.findIndex((item) => (active.get(hostOf(item)) || 0) < perHost);
        if (index < 0) break;
        const [item] = queue.splice(index, 1);
        const host = hostOf(item);
        active.set(host, (active.get(host) || 0) + 1);
        running += 1;
        worker(item).then((r) => results.push(r), (error) => results.push({ url: item, kind: "unknown", detail: `check crashed: ${error.message}` })).finally(() => {
          active.set(host, active.get(host) - 1);
          running -= 1;
          next();
        });
      }
      if (!running && !queue.length) resolve();
    };
    next();
  });
  return results;
}

async function internetAvailable() {
  try { await fetch("https://example.com/", { method: "HEAD", signal: AbortSignal.timeout(10000) }); return true; } catch { return false; }
}

async function brokenLinksSection(pages) {
  const lines = ["## Broken external and affiliate links", ""];
  if (SKIP_LINKS) { lines.push("Skipped (`--skip-links`)."); return { text: lines.join("\n") }; }
  try {
    const links = collectExternalLinks(pages);
    let urls = [...links.keys()].sort();
    const total = urls.length;
    if (urls.length > MAX_LINKS) urls = urls.slice(0, MAX_LINKS);
    if (!(await internetAvailable())) {
      lines.push(`Skipped: no outbound network access, so ${total} external link(s) could not be checked.`);
      return { text: lines.join("\n") };
    }
    const results = await runPool(urls, 8, 2, checkLink);
    const broken = results.filter((r) => r.kind === "broken").sort((a, b) => a.url.localeCompare(b.url));
    const unknown = results.filter((r) => r.kind === "unknown").sort((a, b) => a.url.localeCompare(b.url));
    lines.push(`Checked ${urls.length}${total > urls.length ? ` of ${total}` : ""} unique external links found in article pages (social share/profile links skipped). HEAD first, GET fallback, 15 s timeout, browser User-Agent.`, "");
    lines.push(`- **Broken** (404/410/5xx/DNS failure): ${broken.length}`, `- **Unknown** (401/403/405/429, timeouts, other blocks, suspicious redirects; affiliate networks often block bots, so check these by hand if they matter): ${unknown.length}`, `- OK: ${results.length - broken.length - unknown.length}`, "");
    const pagesFor = (url) => [...(links.get(url) || [])].slice(0, 3).join(", ") + ((links.get(url)?.size || 0) > 3 ? ", …" : "");
    lines.push("### Broken", "", broken.length ? table(["Link", "Result", "Found on"], broken.map((r) => [r.url, r.detail, pagesFor(r.url)])) : "None.", "");
    lines.push("### Unknown", "", unknown.length ? table(["Link", "Result", "Found on"], unknown.map((r) => [r.url, r.detail, pagesFor(r.url)])) : "None.");
    return { text: lines.join("\n") };
  } catch (error) {
    lines.push(`Link check failed: ${error.message}`);
    return { text: lines.join("\n") };
  }
}

// -------------------------------------------------------------- 404 notes

function notFoundSection() {
  const lines = ["## 404 monitoring", ""];
  let eventWired = false;
  const file = join(SITE_DIR, "404.html");
  if (existsSync(file)) eventWired = readFileSync(file, "utf8").includes("page_not_found");
  lines.push(`- The built \`404.html\` ${eventWired ? "sends" : "does **not** send (check src/404.njk)"} a GA4 event \`page_not_found\` (parameters \`page_location\`, \`page_path\`, \`page_referrer\`) through the site's existing \`gtag\`.`);
  lines.push("- 404 hits are therefore recorded in GA4 as that event. To read them: GA4 → **Reports → Engagement → Events** → click `page_not_found`; add `page_location` as a custom dimension (Admin → Custom definitions, event-scoped) to see which URLs, or use **Explore** with `Event name = page_not_found` broken down by `page_location`/`page_referrer`.");
  lines.push("- This report does not pull GA4 numbers: the GA4 Data API needs credentials this repo does not have.");
  try {
    const rules = (loadVercel().redirects || []).filter((r) => !r.has);
    const direct = ["/404", "/404/", "/404.html"].map((p) => rules.find((r) => r.source === p)).filter(Boolean);
    if (direct.length) {
      lines.push(`- \`vercel.json\` redirects ${direct.map((r) => `\`${r.source}\``).join(", ")} → \`${direct[0].destination}\`. That only affects people who request those exact paths. Genuinely missing URLs are not matched by these rules: Vercel serves \`404.html\` with HTTP 404 at the requested URL, so the GA4 event fires with the missing URL as \`page_location\`. Visiting \`/404\` directly never shows the 404 page (it redirects), which is also why a direct visit will not log the event. Redirects were not changed.`);
    } else {
      lines.push("- `vercel.json` has no redirect for `/404`, `/404/` or `/404.html`.");
    }
  } catch (error) {
    lines.push(`- Could not read vercel.json: ${error.message}`);
  }
  return { text: lines.join("\n") };
}

// ------------------------------------------------------------------- main

async function main() {
  const pages = readPages();
  const parts = [`# Daily Insight Desk: weekly SEO report`, "", `Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC from ${pages.length} built pages.`, ""];
  if (!pages.length) {
    parts.push(`No built site found in \`${SITE_DIR}\`. Run \`npm run build\` first.`);
  } else {
    const sections = [];
    for (const run of [() => orphanSection(pages), searchConsoleSection, () => brokenLinksSection(pages), notFoundSection]) {
      try { sections.push((await run()).text); } catch (error) { sections.push(`## Section failed\n\n${error.message}`); }
    }
    parts.push(sections.join("\n\n"));
  }
  const report = parts.join("\n") + "\n";
  writeFileSync(OUT, report);
  console.log(report);
  console.log(`Report written to ${OUT}`);
}

try {
  await main();
} catch (error) {
  console.error(`weekly report failed: ${error.message}`);
  process.exitCode = 1;
}
