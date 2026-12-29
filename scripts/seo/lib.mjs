// Shared helpers for the SEO scripts (prepublish check, redirects, weekly report).
// Everything here reads the *built* site in _site/ plus vercel.json; Node built-ins only.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..");
export const SITE_DIR = join(ROOT, "_site");
export const SITE_URL = "https://dailyinsightdesk.com";
export const VERCEL_JSON = join(ROOT, "vercel.json");

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

export function decodeEntities(text) {
  return String(text ?? "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

export function stripTags(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}

function metaContent(html, attr, name) {
  const re = new RegExp(`<meta\\s+${attr}="${name}"\\s+content="([^"]*)"`, "i");
  const match = html.match(re);
  return match ? decodeEntities(match[1]) : "";
}

export function isStoryUrl(url) {
  return typeof url === "string" && url.startsWith("/stories/") && url !== "/stories/";
}

/** Reads every built HTML page. Returns [] when _site/ does not exist. */
export function readPages() {
  if (!existsSync(SITE_DIR)) return [];
  const pages = [];
  for (const file of walk(SITE_DIR)) {
    if (!file.endsWith(".html")) continue;
    // MyWOT ownership token files are not pages.
    if (/\/mywot[0-9a-f]+\.html$/.test(file)) continue;
    const rel = file.slice(SITE_DIR.length);
    const urlPath = rel.endsWith("/index.html") ? rel.slice(0, -"index.html".length) || "/" : rel;
    const html = readFileSync(file, "utf8");
    const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1];
    const canonical = (html.match(/rel="canonical" href="([^"]+)"/) || [])[1] || "";
    const robots = metaContent(html, "name", "robots");
    const ogType = metaContent(html, "property", "og:type");
    const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1];
    const isStory = isStoryUrl(urlPath);
    pages.push({
      urlPath,
      file,
      html,
      title: decodeEntities(title || "").trim(),
      description: metaContent(html, "name", "description").trim(),
      canonical,
      robots,
      ogType,
      h1: h1 ? stripTags(h1) : "",
      noindex: /noindex/i.test(robots),
      isStory,
      // Articles use layouts/article.njk, which sets og:type=article; stories are
      // AMP pages that also say article, so they are told apart by path.
      isArticle: ogType === "article" && !isStory,
    });
  }
  return pages.sort((a, b) => a.urlPath.localeCompare(b.urlPath));
}

/** Paths listed in _site/sitemap.xml (e.g. "/cleaning/foo/"). */
export function sitemapPaths() {
  const file = join(SITE_DIR, "sitemap.xml");
  if (!existsSync(file)) return [];
  const xml = readFileSync(file, "utf8");
  const out = [];
  for (const match of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const loc = decodeEntities(match[1]).trim();
    if (loc.startsWith(SITE_URL)) out.push(loc.slice(SITE_URL.length) || "/");
  }
  return out;
}

export function loadVercel() {
  return JSON.parse(readFileSync(VERCEL_JSON, "utf8"));
}

function sourceToRegExp(source) {
  // Supports the Vercel source syntax used here: literals, `(.*)`, `:name`, `:name*`.
  let out = "";
  for (let i = 0; i < source.length; ) {
    const rest = source.slice(i);
    let m;
    if (rest.startsWith("(.*)")) { out += "(.*)"; i += 4; }
    else if ((m = rest.match(/^:[A-Za-z_]\w*\*/))) { out += ".*"; i += m[0].length; }
    else if ((m = rest.match(/^:[A-Za-z_]\w*/))) { out += "[^/]+"; i += m[0].length; }
    else { out += rest[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); i += 1; }
  }
  return new RegExp(`^${out}$`);
}

/** Redirect rules without host conditions, as matcher functions. */
export function redirectRules(vercel = loadVercel()) {
  const rules = [];
  for (const entry of vercel.redirects || []) {
    if (!entry.source || entry.has || entry.missing) continue;
    try {
      rules.push({ source: entry.source, destination: entry.destination, permanent: entry.permanent, re: sourceToRegExp(entry.source) });
    } catch { /* unsupported pattern: ignore */ }
  }
  return rules;
}

export function findRedirect(path, rules) {
  const bare = path.length > 1 ? path.replace(/\/$/, "") : path;
  return rules.find((rule) => rule.re.test(path) || rule.re.test(bare) || rule.re.test(bare + "/")) || null;
}

/** Annotations in GitHub Actions, plain lines elsewhere. */
export function formatWarning(message, prefix = "SEO warning:") {
  if (process.env.GITHUB_ACTIONS === "true") {
    const escaped = String(message).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
    return `::warning::${escaped}`;
  }
  return `${prefix} ${message}`;
}
