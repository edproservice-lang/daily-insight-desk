// Insert three product-specific affiliate banners into a guide: after the intro,
// mid-article, and at the end (before Sources). Used by the autowriter and by
// the one-off backfill (node scripts/autowriter/banner-insert.mjs --apply).
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import banners, { hasBanners } from "../../src/_data/banners.js";

const ROOT = join(import.meta.dirname, "..", "..");
const SRC = join(ROOT, "src");
const TODAY = "2026-12-02";
const TAG_RE = /\{\%\s*affiliateBanner\s+"[^"]+"\s*,\s*"[^"]+"\s*%\}/;

export { hasBanners, banners };

function tag(productId, variant) {
  return `{% affiliateBanner "${productId}", "${variant}" %}`;
}

function splitMarkdown(md) {
  if (!md.startsWith("---")) return { fm: "", body: md };
  const end = md.indexOf("\n---", 3);
  if (end === -1) return { fm: "", body: md };
  const close = end + 4; // \n---
  return { fm: md.slice(0, close), body: md.slice(close).replace(/^\n+/, "") };
}

function bumpUpdated(fm) {
  if (!fm) return fm;
  if (/^updated:/m.test(fm)) return fm.replace(/^updated:.*$/m, `updated: ${TODAY}`);
  if (/^date:/m.test(fm)) return fm.replace(/^(date:.*)$/m, `$1\nupdated: ${TODAY}`);
  return fm;
}

function insertAfterIntro(body, line) {
  const headings = [...body.matchAll(/^## .+$/gm)];
  if (!headings.length) {
    const para = body.match(/^.+?(?:\n\n|$)/s);
    const at = para ? para[0].length : 0;
    return `${body.slice(0, at).replace(/\n*$/, "\n\n")}${line}\n\n${body.slice(at).replace(/^\n*/, "")}`;
  }
  const first = headings[0];
  const title = first[0].slice(3).trim();
  if (/^the short answer$/i.test(title)) {
    const at = headings[1] ? headings[1].index : (body.search(/^## Sources\b/m) === -1 ? body.length : body.search(/^## Sources\b/m));
    return `${body.slice(0, at).replace(/\n*$/, "\n\n")}${line}\n\n${body.slice(at)}`;
  }
  // Lead paragraph(s) before the first H2.
  return `${body.slice(0, first.index).replace(/\n*$/, "\n\n")}${line}\n\n${body.slice(first.index)}`;
}

function insertMid(body, line, productId) {
  const productPos = body.search(/\{%\s*product\s+"[a-z0-9]+"\s*%\}/);
  const introPos = body.search(TAG_RE);
  const sourcesPos = body.search(/^## Sources\b/m);
  const headings = [...body.matchAll(/^## .+$/gm)];
  const skip = /the short answer|sources|who (it|this) is for|who it.?s ideal for|pros and cons|where .+ fits|faq/i;
  // The mid banner must sit BETWEEN the intro and the first product card, never after the product.
  const lower = introPos === -1 ? 0 : introPos + 40;
  const upper = productPos !== -1 ? productPos : (sourcesPos !== -1 ? sourcesPos : body.length);
  let pool = headings.filter((h) => !skip.test(h[0]) && h.index > lower && h.index < upper);
  if (productPos !== -1 && pool.length) {
    const lastBefore = pool[pool.length - 1];
    const between = body.slice(lastBefore.index, productPos);
    if ((between.match(/^## /gm) || []).length === 1 && between.length < 2800 && pool.length > 1) {
      pool = pool.filter((h) => h !== lastBefore);
    }
  }
  if (!pool.length) {
    const start = introPos === -1 ? 0 : (body.indexOf("\n\n", introPos) === -1 ? introPos : body.indexOf("\n\n", introPos));
    const end = upper;
    const midAt = Math.max(start, Math.floor((start + end) / 2));
    let cut = body.lastIndexOf("\n\n", midAt);
    if (cut <= start || cut >= end) cut = midAt;
    return `${body.slice(0, cut).replace(/\n*$/, "\n\n")}${line}\n\n${body.slice(cut).replace(/^\n*/, "")}`;
  }
  const midAt = Math.floor((lower + upper) / 2);
  const target = pool.reduce((best, h) => (Math.abs(h.index - midAt) < Math.abs(best.index - midAt) ? h : best));
  return `${body.slice(0, target.index).replace(/\n*$/, "\n\n")}${line}\n\n${body.slice(target.index)}`;
}

export function stripAffiliateBanners(markdown) {
  return markdown.replace(/\n*\{%\s*affiliateBanner\s+"[^"]+"\s*,\s*"[^"]+"\s*%\}\n*/g, "\n\n").replace(/\n{3,}/g, "\n\n");
}

function insertEnd(body, line, productId) {
  const sourcesPos = body.search(/^## Sources\b/m);
  const limit = sourcesPos === -1 ? body.length : sourcesPos;
  const all = [...body.matchAll(/\{%\s*product\s+"[^"]+"\s*%\}/g)].filter((m) => m.index < limit);
  let at;
  if (all.length) {
    const last = all[all.length - 1];
    at = last.index + last[0].length;
  } else {
    at = limit;
  }
  return `${body.slice(0, at).replace(/\n*$/, "\n\n")}${line}\n\n${body.slice(at).replace(/^\n*/, "")}`;
}

/**
 * Insert intro / mid / end banners for a product. Works on a body (no front
 * matter) or a full markdown file. No-ops when banners already exist, or when
 * the product has no banner set (for example ultraair).
 */
export function insertAffiliateBanners(markdown, productId) {
  if (!productId || !hasBanners(productId)) return markdown;
  if (TAG_RE.test(markdown)) return markdown;
  const { fm, body: raw } = splitMarkdown(markdown);
  let body = raw;
  body = insertAfterIntro(body, tag(productId, "intro"));
  body = insertMid(body, tag(productId, "mid"), productId);
  body = insertEnd(body, tag(productId, "end"), productId);
  if (!fm) return body;
  return `${bumpUpdated(fm)}\n\n${body.replace(/^\n+/, "")}`;
}

export function primaryProductId(body) {
  const m = body.match(/\{%\s*product\s+"([a-z0-9]+)"\s*%\}/);
  return m ? m[1] : null;
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? (e.name.startsWith("_") || e.name === "assets" ? [] : walk(join(dir, e.name)))
      : [join(dir, e.name)]
  );
}

function bannerCount(text) {
  return (text.match(/\{%\s*affiliateBanner\s+"/g) || []).length;
}

export function applyToExistingArticles() {
  const files = walk(SRC).filter((f) => f.endsWith(".md"));
  const report = { updated: [], already: [], skippedNoProduct: [], skippedNoBanners: [] };
  for (const file of files) {
    const raw = readFileSync(file, "utf8");
    if (!/^---[\s\S]*?tags:\s*guide/m.test(raw) && !/^tags:\s*guide/m.test(raw.split("\n---")[0] || "")) {
      // Cheap guide check: only article markdown in silo folders uses the product shortcode.
    }
    if (!/\{%\s*product\s+"[a-z0-9]+"\s*%\}/.test(raw) && !/^tags:\s*guide/m.test(raw)) continue;
    // Only process guide articles (front matter tags: guide).
    const fm = raw.startsWith("---") ? raw.slice(4, raw.indexOf("\n---", 3)) : "";
    if (!/^tags:\s*guide\s*$/m.test(fm) && !/tags:\s*guide/.test(fm)) continue;

    const productId = primaryProductId(raw);
    const rel = file.slice(SRC.length + 1);
    const reapply = process.argv.includes("--reapply");
    // Leave the garlic guide's chef/lander/rinse banners where they already are.
    if (/affiliateBanner\s+"[^"]+"\s*,\s*"(chef|lander|rinse)"/.test(raw)) {
      report.already.push({ file: rel, productId });
      continue;
    }
    if (!reapply && bannerCount(raw) >= 3) {
      report.already.push({ file: rel, productId });
      continue;
    }
    let source = raw;
    if (reapply && bannerCount(raw)) source = stripAffiliateBanners(raw);
    if (!productId) {
      report.skippedNoProduct.push(rel);
      continue;
    }
    if (!hasBanners(productId)) {
      report.skippedNoBanners.push({ file: rel, productId });
      continue;
    }
    const next = insertAffiliateBanners(source, productId);
    if (next !== source) {
      writeFileSync(file, next.endsWith("\n") ? next : `${next}\n`);
      report.updated.push({ file: rel, productId, banners: bannerCount(next) });
    }
  }
  return report;
}

const thisFile = fileURLToPath(import.meta.url);
if (process.argv[1] && pathToFileURL(process.argv[1]).href === pathToFileURL(thisFile).href && (process.argv.includes("--apply") || process.argv.includes("--reapply"))) {
  const report = applyToExistingArticles();
  console.log(JSON.stringify(report, null, 2));
  console.log(`updated=${report.updated.length} already=${report.already.length} skippedNoProduct=${report.skippedNoProduct.length} skippedNoBanners=${report.skippedNoBanners.length}`);
}
