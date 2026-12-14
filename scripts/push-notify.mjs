#!/usr/bin/env node
/**
 * Push notification script for newly published articles.
 * 
 * Usage via GitHub Actions:
 *   - On push: runs on added src markdown files, only published (not draft/future) articles
 *   - Via workflow_dispatch: test with a given article path and dry_run option
 * 
 * Posts ONE push per newly added, published article via the Cloudflare Worker /notify endpoint.
 * Maximum 3 pushes per run, waits ~10s between sends.
 * Never fails the workflow if the Worker is down (continue-on-error).
 */

import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOG_PATH = join(ROOT, "scripts/push-log.json");
const DRY_RUN = /^(1|true|yes)$/i.test(String(process.env.DRY_RUN || ""));

const SITE_KEY = "daily";
const PUSH_WORKER_URL = process.env.PUSH_WORKER_URL || "";
const NOTIFY_SECRET = process.env.PUSH_NOTIFY_SECRET || "";
const ONLY_SLUGS = new Set(
  (process.env.ONLY_SLUGS || "").trim().split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
);

function log(message) {
  console.log(message);
}

function fetchAddedMarkdownFiles() {
  const before = process.env.GITHUB_EVENT_BEFORE || "";
  const after = process.env.GITHUB_SHA || "HEAD";

  let files = [];

  if (!before || /^0+$/.test(before)) {
    try {
      const out = execSync("git diff --name-only --diff-filter=A HEAD~1 HEAD", {
        cwd: ROOT,
        encoding: "utf8",
      });
      files = out.split("\n").map((s) => s.trim()).filter((s) => s.startsWith("src/") && s.endsWith(".md"));
    } catch {
      return [];
    }
  } else {
    try {
      const out = execSync(`git diff --name-only --diff-filter=A ${before} ${after}`, {
        cwd: ROOT,
        encoding: "utf8",
      });
      files = out.split("\n").map((s) => s.trim()).filter((s) => s.startsWith("src/") && s.endsWith(".md"));
    } catch (err) {
      log(`Could not diff added files: ${err.message}`);
      return [];
    }
  }

  return files;
}

function parseFrontMatter(file) {
  const text = readFileSync(file, "utf8");
  if (!text.startsWith("---")) return null;
  const end = text.indexOf("\n---", 3);
  if (end < 0) return null;
  const block = text.slice(4, end);
  const fields = {};
  for (const line of block.split("\n")) {
    if (/^\s/.test(line)) continue; // nested keys (story pages etc.) must not overwrite top-level fields
    const colonIdx = line.indexOf(":");
    if (colonIdx < 0) continue;
    const key = line.slice(0, colonIdx).trim();
    let value = line.slice(colonIdx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in fields)) fields[key] = value;
  }
  return fields;
}

function isPublished(data) {
  const date = data.date ? new Date(data.date) : null;
  const updated = data.updated ? new Date(data.updated) : null;
  const now = new Date();

  if (date && date > now) return false; // future-dated
  if (data.draft === true) return false; // explicitly draft

  // If there's a date and it's in the future, skip
  if (date && isNaN(date)) return false;

  return true;
}

function getArticleData(file) {
  const data = parseFrontMatter(file);
  if (!data) return null;

  if (!isPublished(data)) return null;

  const slug = data.slug || file.split("/").pop().replace(/\.md$/, "");
  const permalink = data.permalink || `/${data.silo || "guides"}/${slug}/`;
  const title = data.title || slug;
  const description = data.description || data.dek || "";
  const hero = data.hero || "";

  return {
    slug,
    permalink,
    title,
    description,
    hero,
    url: `${new URL(siteUrl).origin}${permalink}`,
  };
}

const siteUrl = (() => {
  try {
    const s = readFileSync(join(ROOT, "src/_data/site.js"), "utf8");
    const m = s.match(/url:\s*"([^"]+)"/);
    return m ? m[1] : "https://dailyinsightdesk.com";
  } catch {
    return "https://dailyinsightdesk.com";
  }
})();

async function postNotify(article, cursor) {
  if (!PUSH_WORKER_URL || !NOTIFY_SECRET) {
    log("Skipping: PUSH_WORKER_URL or PUSH_NOTIFY_SECRET not set");
    return { sent: 0, failed: 0, cursor: null };
  }

  const payload = {
    site: SITE_KEY || "daily",
    title: article.title,
    body: article.description,
    url: article.url,
    image: article.hero || undefined,
    ...(cursor ? { cursor } : {}),
  };

  try {
    const response = await fetch(`${PUSH_WORKER_URL}/notify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${NOTIFY_SECRET}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));
    log(`Worker /notify HTTP ${response.status}: sent=${data.sent ?? "?"} failed=${data.failed ?? "?"} removed=${data.removed ?? "?"}${data.error ? " error=" + data.error : ""}${Array.isArray(data.errors) && data.errors.length ? " errors=" + JSON.stringify(data.errors) : ""}`);
    return {
      sent: data.sent || 0,
      failed: data.failed || 0,
      removed: data.removed || 0,
      cursor: data.cursor || null,
    };
  } catch (err) {
    log(`notify request error: ${err.message}`);
    return { sent: 0, failed: 1, cursor: null };
  }
}

async function main() {
  log(`Push notify script started${DRY_RUN ? " (dry run)" : ""}`);

  if (!PUSH_WORKER_URL || !NOTIFY_SECRET) {
    log("Skipping: PUSH_WORKER_URL or PUSH_NOTIFY_SECRET not configured");
    process.exit(0);
  }

  let addedFiles = fetchAddedMarkdownFiles();
  if (ONLY_SLUGS.size > 0) {
    // Manual test run: load the requested articles directly from src/.
    const { execSync: ex } = await import("node:child_process");
    const all = ex("git ls-files src", { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => f.endsWith(".md"));
    addedFiles = all.filter((f) => ONLY_SLUGS.has(f.split("/").pop().replace(/\.md$/, "")));
  }
  log(`Added markdown files in this push: ${addedFiles.length || "(none)"}`);

  if (!addedFiles.length) {
    log("No new markdown files to process");
    process.exit(0);
  }

  const articles = [];
  for (const file of addedFiles) {
    const data = getArticleData(file);
    if (data) {
      articles.push(data);
    }
  }

  // Filter by ONLY_SLUGS if provided (for workflow_dispatch testing)
  if (ONLY_SLUGS.size > 0) {
    const filtered = articles.filter((a) => ONLY_SLUGS.has(a.slug));
    log(`Filtered to ONLY_SLUGS: ${filtered.map((a) => a.slug).join(", ")}`);
    articles.length = 0;
    articles.push(...filtered);
  }

  log(`Published articles to push: ${articles.length}`);

  if (!articles.length) {
    log("No published articles to push (all are drafts or future-dated)");
    process.exit(0);
  }

  // Load sent log for idempotency
  let sentLog = { posts: [] };
  try {
    if (existsSync(LOG_PATH)) {
      sentLog = JSON.parse(readFileSync(LOG_PATH, "utf8"));
    }
  } catch {
    // ignore
  }

  const maxPushes = 3;
  let pushed = 0;
  let idx = 0;

  while (pushed < maxPushes && idx < articles.length) {
    const article = articles[idx];
    idx++;

    // Idempotency check: skip if already sent
    if (sentLog.posts && sentLog.posts.some((p) => p.url === article.url)) {
      log(`Skipping already-sent article: ${article.slug}`);
      pushed++; // count it so we don't loop forever
      continue;
    }

    log(`Pushing article: ${article.title} (${article.slug})`);

    const result = await postNotify(article);

    if (result.sent > 0) {
      // Record in sent log
      sentLog.posts = sentLog.posts || [];
      sentLog.posts.push({
        url: article.url,
        title: article.title,
        slug: article.slug,
        sentAt: new Date().toISOString(),
      });

mkdirSync(dirname(LOG_PATH), { recursive: true });
      writeFileSync(LOG_PATH, JSON.stringify(sentLog, null, 2) + "\n");
      log(`Sent: ${article.title}`);
    } else {
      log(`Failed to send: ${article.title} (worker may be down)`);
    }

    pushed++;
    if (pushed < maxPushes && idx < articles.length) {
      await new Promise((resolve) => setTimeout(resolve, 10000));
    }
  }

  if (sentLog.posts.length > 0) {
    writeFileSync(LOG_PATH, JSON.stringify(sentLog, null, 2) + "\n");
  }

  log(`Push notify complete: ${pushed} article(s) processed`);
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});