#!/usr/bin/env node
// Pre-publish SEO checks (warnings only). Runs after `eleventy` and
// scripts/check-site.js in `npm run build` and reads the built pages in _site/.
//
// Warns about, for articles:
//   - SEO title (the rendered <title>) longer than 60 characters
//   - meta description longer than 160 or shorter than 70 characters
// and across all indexable pages (articles, stories, shelves, tools):
//   - two pages sharing the same <title>
//   - two pages sharing the same meta description
// and between articles:
//   - likely same search intent (see INTENT_THRESHOLD below)
//
// This script NEVER fails the build: it always exits 0, even if it crashes.
// Set SEO_WARNINGS_FILE=<path> to also write the warnings to a markdown file
// (the file is never committed; it is only written when the variable is set).
import { writeFileSync } from "node:fs";
import { SITE_DIR, formatWarning, readPages } from "./lib.mjs";

const TITLE_MAX = 60;
const DESC_MAX = 160;
const DESC_MIN = 70;

// Two articles are flagged as probably targeting the same intent when the Jaccard
// similarity (|A∩B| / |A∪B|) of their normalized keyword token sets is >= 0.6.
// Each article's token set is the union of the words in its H1 title, its SEO
// title and its URL slug. Stop words are dropped and plurals folded, but intent
// words such as "best", "worth", "work", "vs" and "how" are kept on purpose, so
// "Best X" (shopping), "Is X worth it?" (verdict) and "X vs Y" (comparison)
// are NOT treated as the same intent just because they name the same product.
// 0.6 means roughly two thirds of the distinctive words are shared, which in
// practice is "same question, reworded". Treat hits as a prompt to review, not
// as an error.
const INTENT_THRESHOLD = 0.6;

const STOP = new Set([
  "a", "an", "the", "to", "of", "for", "and", "or", "in", "on", "at", "from", "with", "by", "as", "is", "are", "be",
  "do", "does", "did", "can", "will", "should", "what", "why", "when", "which", "you", "your", "it", "its",
  "this", "that", "guide", "review", "honest", "really", "actually", "daily", "insight", "desk", "my", "our", "i",
  "we", "than", "more", "most", "limits", "limit", "real", "answer", "answers", "tested",
]);

function tokens(text) {
  const words = String(text)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const out = new Set();
  for (let word of words) {
    if (STOP.has(word)) continue;
    if (word.length > 3 && word.endsWith("ies")) word = word.slice(0, -3) + "y";
    else if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) word = word.slice(0, -1);
    if (!STOP.has(word) && word.length > 1) out.add(word);
  }
  return out;
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
}

function collectWarnings(pages) {
  const warnings = [];
  const warn = (url, message) => warnings.push({ url, message });
  const articles = pages.filter((p) => p.isArticle && !p.noindex);

  for (const page of articles) {
    if (page.title.length > TITLE_MAX) {
      warn(page.urlPath, `SEO title is ${page.title.length} characters (max ${TITLE_MAX}): "${page.title}"`);
    }
    const len = page.description.length;
    if (len > DESC_MAX) warn(page.urlPath, `meta description is ${len} characters (max ${DESC_MAX})`);
    else if (len < DESC_MIN) warn(page.urlPath, `meta description is ${len} characters (min ${DESC_MIN})`);
  }

  const indexable = pages.filter((p) => !p.noindex);
  for (const [field, label] of [["title", "title"], ["description", "meta description"]]) {
    const groups = new Map();
    for (const page of indexable) {
      const key = page[field].toLowerCase().replace(/\s+/g, " ");
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(page.urlPath);
    }
    for (const urls of groups.values()) {
      if (urls.length > 1) warn(urls.join(" + "), `${urls.length} pages share the same ${label}`);
    }
  }

  const prepared = articles.map((page) => ({
    page,
    set: tokens([page.h1, page.title, (page.urlPath.split("/").filter(Boolean).pop() || "").replace(/-/g, " ")].join(" ")),
  }));
  for (let i = 0; i < prepared.length; i += 1) {
    for (let j = i + 1; j < prepared.length; j += 1) {
      const best = jaccard(prepared[i].set, prepared[j].set);
      if (best >= INTENT_THRESHOLD) {
        warn(
          `${prepared[i].page.urlPath} + ${prepared[j].page.urlPath}`,
          `articles may target the same intent (token overlap ${best.toFixed(2)} >= ${INTENT_THRESHOLD}); merge, differentiate, or cross-link them deliberately`,
        );
      }
    }
  }
  return warnings;
}

function main() {
  const pages = readPages();
  if (!pages.length) {
    console.log(`SEO prepublish check skipped: no built pages in ${SITE_DIR}`);
    return;
  }
  const warnings = collectWarnings(pages);
  if (!warnings.length) {
    console.log(`SEO prepublish check: ${pages.length} pages, no warnings.`);
  } else {
    for (const w of warnings) console.log(formatWarning(`${w.url} — ${w.message}`));
    console.log(`SEO prepublish check: ${warnings.length} warning(s) across ${pages.length} pages (warnings never fail the build).`);
  }
  const out = process.env.SEO_WARNINGS_FILE;
  if (out) {
    const lines = ["# SEO pre-publish warnings", "", warnings.length ? `${warnings.length} warning(s).` : "No warnings.", ""];
    for (const w of warnings) lines.push(`- \`${w.url}\` — ${w.message}`);
    writeFileSync(out, lines.join("\n") + "\n");
  }
}

try {
  main();
} catch (error) {
  console.log(`SEO prepublish check crashed (ignored, build continues): ${error && error.stack ? error.stack : error}`);
}
process.exit(0);
