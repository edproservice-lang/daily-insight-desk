#!/usr/bin/env node
// Keeps article URL changes from turning into 404s.
//
//   node scripts/seo/redirects.mjs            (= --check, runs in `npm run build`)
//       Warns about every URL in scripts/seo/known-urls.json that no longer exists
//       in _site/ and has no redirect in vercel.json. Warnings never fail the build.
//
//   node scripts/seo/redirects.mjs --update [--base <git-ref>] [--dry-run]
//       Run after a build. For each known URL that disappeared it adds a 301
//       redirect to vercel.json, but only when the move is unambiguous:
//         1. git sees the source file renamed (or its permalink/story slug edited)
//            relative to --base (default HEAD; includes staged and unstaged edits
//            of tracked files), and the new URL exists; or
//         2. exactly one current URL has the same last path segment (slug) under
//            another path of the same kind (never crossing between articles and
//            Web Stories, and never targeting noindex or unrelated pages).
//       Anything else is only flagged. Existing redirects are never modified or
//       reordered (new entries are appended to the end of "redirects" textually,
//       so the rest of vercel.json stays byte-identical). The manifest then gets
//       any new URLs added.
//
//   --retire <path> [...]   (with --update) mark URLs as intentionally gone so they
//                           stop being flagged (stored in known-urls.json "retired").
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SITE_DIR, SITE_URL, VERCEL_JSON, findRedirect, formatWarning, isStoryUrl, loadVercel, readPages, redirectRules, sitemapPaths } from "./lib.mjs";
import { movesSince } from "./git-urls.mjs";

const MANIFEST = join(import.meta.dirname, "known-urls.json");

function loadManifest() {
  if (!existsSync(MANIFEST)) return { urls: [], retired: [] };
  const data = JSON.parse(readFileSync(MANIFEST, "utf8"));
  return { urls: data.urls || [], retired: data.retired || [] };
}

function saveManifest(manifest) {
  const body = {
    _comment: "Known published URLs (sitemap pages incl. stories). Maintained by `node scripts/seo/redirects.mjs --update`; used to warn when a URL disappears without a redirect.",
    urls: [...new Set(manifest.urls)].sort(),
    retired: [...new Set(manifest.retired)].sort(),
  };
  writeFileSync(MANIFEST, JSON.stringify(body, null, 2) + "\n");
}

function currentState() {
  const pages = readPages();
  const existing = new Set(pages.map((p) => p.urlPath));
  const indexable = new Map(pages.filter((p) => !p.noindex).map((p) => [p.urlPath, p]));
  const sitemap = sitemapPaths();
  return { existing, indexable, sitemap, built: pages.length > 0 };
}

function check() {
  const { existing, built } = currentState();
  if (!built) {
    console.log("SEO redirect check skipped: no built site in _site/");
    return;
  }
  const manifest = loadManifest();
  const rules = redirectRules();
  const retired = new Set(manifest.retired);
  let problems = 0;
  for (const url of manifest.urls) {
    if (existing.has(url) || retired.has(url)) continue;
    if (findRedirect(url, rules)) continue;
    problems += 1;
    console.log(formatWarning(`${url} was published before but no longer exists and has no redirect in vercel.json. Run "node scripts/seo/redirects.mjs --update" or add a redirect (or --retire it if removal is intended).`, "SEO warning:"));
  }
  // A redirect pointing at a page that no longer exists is just as bad as no redirect.
  for (const rule of rules) {
    const dest = rule.destination;
    if (!dest || !dest.startsWith("/") || /[:(*]/.test(dest)) continue;
    const clean = dest.split(/[?#]/)[0];
    const asFile = existsSync(join(SITE_DIR, clean)) && !clean.endsWith("/");
    if (existing.has(clean) || asFile || findRedirect(clean, rules)) continue;
    problems += 1;
    console.log(formatWarning(`redirect ${rule.source} -> ${dest} points to a page that does not exist`, "SEO warning:"));
  }
  console.log(`SEO redirect check: ${manifest.urls.length} known URLs, ${problems} warning(s) (warnings never fail the build).`);
}

function pathSegments(path) {
  return String(path || "").split("/").filter(Boolean);
}

function appendRedirects(entries) {
  const text = readFileSync(VERCEL_JSON, "utf8");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const key = text.indexOf('"redirects"');
  const open = text.indexOf("[", key);
  let depth = 0, close = -1, inString = false;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i += 1;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "[") depth += 1;
    else if (ch === "]") { depth -= 1; if (depth === 0) { close = i; break; } }
  }
  if (key < 0 || open < 0 || close < 0) throw new Error("could not locate the redirects array in vercel.json");
  const lastEntryEnd = text.lastIndexOf("}", close) + 1;
  const block = entries.map((e) =>
    [`    {`, `      "source": ${JSON.stringify(e.source)},`, `      "destination": ${JSON.stringify(e.destination)},`, `      "permanent": true`, `    }`].join(eol),
  ).join("," + eol);
  const next = text.slice(0, lastEntryEnd) + "," + eol + block + text.slice(lastEntryEnd);
  const before = JSON.parse(text);
  const after = JSON.parse(next); // throws if we broke the JSON
  if (JSON.stringify(after.redirects.slice(0, before.redirects.length)) !== JSON.stringify(before.redirects)) {
    throw new Error("refusing to write: existing redirects would change");
  }
  return next;
}

function update(args) {
  const { existing, indexable, sitemap, built } = currentState();
  if (!built) {
    console.error('No built site in _site/. Run "npx eleventy" first, then re-run with --update.');
    process.exitCode = 1;
    return;
  }
  const manifest = loadManifest();
  const dry = args.includes("--dry-run");
  const baseIdx = args.indexOf("--base");
  const base = baseIdx >= 0 ? args[baseIdx + 1] : "HEAD";
  const retireIdx = args.indexOf("--retire");
  if (retireIdx >= 0) {
    for (const p of args.slice(retireIdx + 1)) if (p.startsWith("/")) manifest.retired.push(p.endsWith("/") ? p : `${p}/`);
  }
  const retired = new Set(manifest.retired);
  const rules = redirectRules();
  const vercel = loadVercel();
  const existingSources = new Set((vercel.redirects || []).map((r) => r.source));

  let moves = [];
  try { moves = movesSince(base); } catch (error) { console.warn(`git rename detection unavailable (${error.message}); using slug matching only`); }
  const byOld = new Map(moves.filter((m) => m.to).map((m) => [m.from, m]));

  const missing = manifest.urls.filter((url) => !existing.has(url) && !retired.has(url) && !findRedirect(url, rules));
  const slugIndex = new Map();
  for (const [url, page] of indexable) {
    const segs = pathSegments(url);
    if (segs.length < 2 || url.startsWith("/authors/")) continue;
    const seg = segs[segs.length - 1];
    if (!slugIndex.has(seg)) slugIndex.set(seg, []);
    slugIndex.get(seg).push(page);
  }

  const additions = [];
  const flagged = [];
  for (const url of missing) {
    let dest = null, why = "";
    const story = isStoryUrl(url);
    const move = byOld.get(url);
    if (move && indexable.has(move.to) && isStoryUrl(move.to) === story) {
      dest = move.to;
      why = `git detected ${move.file} -> ${move.newFile}`;
    } else {
      const segs = pathSegments(url);
      if (segs.length >= 2 && !url.startsWith("/authors/")) {
        const slug = segs[segs.length - 1];
        const same = (slugIndex.get(slug) || []).filter((candidate) => {
          if (candidate.urlPath === url) return false;
          // Never cross between articles/pages and Web Stories.
          if (isStoryUrl(candidate.urlPath) !== story) return false;
          // An article outside /tools/ may only slug-match another article,
          // never a calculator or other unrelated page.
          if (!story && !url.startsWith("/tools/") && !candidate.isArticle) return false;
          return true;
        });
        if (same.length === 1) {
          dest = same[0].urlPath;
          why = "same slug under another path";
        }
      }
    }
    if (dest && dest !== url && !existingSources.has(url)) additions.push({ source: url, destination: dest, why });
    else flagged.push(url);
  }

  const redirectedTo = new Set((vercel.redirects || []).map((r) => r.destination));
  for (const add of additions) {
    if (redirectedTo.has(add.source)) {
      console.warn(`SEO warning: existing redirect(s) already point to ${add.source}, which now redirects to ${add.destination}; update them manually to avoid chains (not touched).`);
    }
  }

  if (additions.length && !dry) writeFileSync(VERCEL_JSON, appendRedirects(additions));
  for (const add of additions) console.log(`${dry ? "[dry-run] would add" : "Added"} 301 ${add.source} -> ${add.destination} (${add.why})`);
  for (const url of flagged) console.warn(`SEO warning: ${url} disappeared and the new location is ambiguous or unknown; add a redirect manually (or --retire it).`);

  if (!dry) {
    saveManifest({ urls: [...manifest.urls, ...sitemap.filter((u) => existing.has(u))], retired: manifest.retired });
    console.log(`Manifest updated: ${loadManifest().urls.length} known URLs.`);
  }
  if (!additions.length && !flagged.length) console.log("No missing URLs.");
}

const args = process.argv.slice(2);
try {
  if (args.includes("--update")) update(args);
  else check();
} catch (error) {
  if (args.includes("--update")) {
    console.error(`redirects --update failed: ${error.message}`);
    process.exitCode = 1;
  } else {
    // --check is advisory: never break the build.
    console.log(`SEO redirect check crashed (ignored, build continues): ${error && error.stack ? error.stack : error}`);
  }
}
if (!args.includes("--update")) process.exitCode = 0;
