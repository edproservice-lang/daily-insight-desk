#!/usr/bin/env node
/**
 * Post newly published guides to the author's Facebook Page and Instagram,
 * then to the site page when META_SITE_* secrets are configured.
 *
 * Default (push to main): newly added guide markdown files under src/, plus
 * recent (last 10 days) guides not fully in scripts/social/posted-log.json,
 * so a failed run is retried on the next push instead of being lost.
 * Manual: ONLY_SLUGS=slug-a,slug-b node scripts/social/post-articles.mjs
 * Backfill slot: BACKFILL=true BACKFILL_SLOT=1 node scripts/social/post-articles.mjs
 * Dry run: DRY_RUN=true ...
 *
 * Pacing (anti-spam, 2026-12-16): Emma Collins and Nate Brooks are the same
 * author accounts on dailyinsightdesk.com and dispatchcove.com, and both
 * repos run on the same schedule, so posting is deliberately spread out:
 * a site-specific random start delay (Daily earlier, Dispatch later),
 * 30-90s random gaps between destinations of one article, 2-5min random
 * gaps between articles in one run, at most 3 articles per push run, and
 * backlog capped at 2 articles per author per day per site (and held when
 * the author already has 4 posts today on that site). Backfill slots:
 * Daily posts backlog in slots 1 and 3, Dispatch in slots 1-4, one oldest
 * unposted article per slot until the backlog reaches zero. The posted log
 * still prevents duplicates. SOCIAL_SPACING=off disables the waits.
 *
 * Never prints access tokens.
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import site from "../../src/_data/site.js";
import { byId } from "../../src/_data/authors.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const LOG_PATH = join(ROOT, "scripts/social/posted-log.json");
const GRAPH = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v21.0"}`;
const DRY_RUN = /^(1|true|yes)$/i.test(String(process.env.DRY_RUN || ""));
const SITE_HOST = new URL(site.url).hostname;
const SPACING_OFF = /^(off|0|false|no)$/i.test(String(process.env.SOCIAL_SPACING || ""));
// Emma/Nate accounts are shared between the two sites and both repos share
// the same cron slots, so each site waits a different random window before
// posting: Daily goes first, Dispatch later, never in the same burst.
const PACING = SITE_HOST.includes("dispatchcove")
  ? { backfillSlots: [1, 2, 3, 4], backfillDelayMin: [8, 15], pushDelayMin: [4, 9] }
  : { backfillSlots: [1, 3], backfillDelayMin: [1, 6], pushDelayMin: [0, 3] };
const DEST_GAP_SEC = [30, 90];
const ARTICLE_GAP_SEC = [120, 300];
const MAX_ARTICLES_PER_PUSH_RUN = 3;
const MAX_BACKLOG_PER_AUTHOR_PER_DAY = 2;
const BACKLOG_HOLD_TOTAL_TODAY = 4;

function log(message) {
  console.log(message);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pace(label, minSec, maxSec) {
  if (SPACING_OFF || maxSec <= 0) return;
  const seconds = minSec + Math.random() * (maxSec - minSec);
  log(`Pacing: waiting ${Math.round(seconds)}s (${label}).`);
  if (!DRY_RUN) await sleep(seconds * 1000);
}

function fortalezaDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

function postedTodayCounts(authorId, guides, logData) {
  const today = fortalezaDate();
  const dateBySlug = new Map(guides.map((g) => [g.slug, String(g.date || "").slice(0, 10)]));
  let total = 0;
  let backlog = 0;
  for (const row of logData.posts || []) {
    if (row.authorId !== authorId || !row.postedAt) continue;
    if (fortalezaDate(new Date(row.postedAt)) !== today) continue;
    total += 1;
    const guideDate = dateBySlug.get(row.slug);
    if (guideDate && guideDate < today) backlog += 1;
  }
  return { total, backlog };
}

function backlogEligible(article, guides, logData, cap = MAX_BACKLOG_PER_AUTHOR_PER_DAY) {
  const counts = postedTodayCounts(article.authorId, guides, logData);
  return counts.backlog < cap && counts.total < BACKLOG_HOLD_TOTAL_TODAY;
}

function redact(value) {
  const text = String(value ?? "");
  return text.replace(/access_token=[^&\s]+/gi, "access_token=REDACTED")
    .replace(/"(access_token|token)":\s*"[^"]*"/gi, '"$1":"REDACTED"');
}

async function graph(method, path, { token, params = {}, form } = {}) {
  const url = new URL(`${GRAPH}${path}`);
  const body = new URLSearchParams();
  if (form) {
    for (const [key, value] of Object.entries(form)) {
      if (value != null && value !== "") body.set(key, String(value));
    }
    if (token) body.set("access_token", token);
  } else {
    for (const [key, value] of Object.entries(params)) {
      if (value != null && value !== "") url.searchParams.set(key, String(value));
    }
    if (token) url.searchParams.set("access_token", token);
  }
  const response = await fetch(url, {
    method,
    headers: form ? { "Content-Type": "application/x-www-form-urlencoded" } : undefined,
    body: form ? body : undefined,
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch {
    throw new Error(`Graph ${method} ${path} returned non-JSON (${response.status}): ${redact(text).slice(0, 300)}`);
  }
  if (!response.ok || data.error) {
    const err = data.error || {};
    throw new Error(`Graph ${method} ${path} failed (${response.status}): ${err.message || redact(text).slice(0, 300)}${err.code != null ? ` [code ${err.code}]` : ""}`);
  }
  return data;
}

function envAccount(prefix) {
  const pageId = (process.env[`${prefix}_PAGE_ID`] || "").trim();
  const token = (process.env[`${prefix}_PAGE_TOKEN`] || "").trim();
  const igId = (process.env[`${prefix}_IG_ID`] || "").trim();
  if (!pageId && !token && !igId) return null;
  return { pageId, token, igId, source: "env" };
}

function localAccounts() {
  const file = join(homedir(), ".secrets/meta_page_tokens.json");
  if (!existsSync(file)) return {};
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const list = raw.data || raw;
  const wanted = {
    "Emma Collins": "emma",
    "Nate Brooks": "nate",
    [site.name]: "site",
  };
  const out = {};
  for (const item of list) {
    const key = wanted[item.name];
    if (!key) continue;
    const ig = item.instagram_business_account || {};
    out[key] = {
      pageId: String(item.id || ""),
      token: String(item.access_token || ""),
      igId: String(ig.id || ""),
      source: "local-secrets",
    };
  }
  return out;
}

function loadAccounts() {
  const local = (process.env.GITHUB_ACTIONS || process.env.CI) ? {} : localAccounts();
  const emma = envAccount("META_EMMA") || local.emma || null;
  const nate = envAccount("META_NATE") || local.nate || null;
  const siteAcct = envAccount("META_SITE") || local.site || null;
  const ready = (acct) => acct && acct.pageId && acct.token;
  return {
    "emma-collins": ready(emma) ? emma : null,
    "nate-brooks": ready(nate) ? nate : null,
    site: ready(siteAcct) ? siteAcct : null,
  };
}

function loadLog() {
  if (!existsSync(LOG_PATH)) return { posts: [] };
  try {
    const data = JSON.parse(readFileSync(LOG_PATH, "utf8"));
    if (!data || !Array.isArray(data.posts)) return { posts: [] };
    return data;
  } catch {
    return { posts: [] };
  }
}

function saveLog(logData) {
  mkdirSync(dirname(LOG_PATH), { recursive: true });
  writeFileSync(LOG_PATH, `${JSON.stringify(logData, null, 2)}\n`);
}

function fmValue(block, key) {
  const re = new RegExp("^" + key + ":\\s*(.*)$", "m");
  const match = block.match(re);
  if (!match) return "";
  let value = match[1].trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  return value;
}

function parseFrontMatter(file) {
  const text = readFileSync(file, "utf8");
  if (!text.startsWith("---")) return null;
  const end = text.indexOf("\n---", 3);
  if (end < 0) return null;
  const block = text.slice(4, end);
  return {
    tags: fmValue(block, "tags"),
    slug: fmValue(block, "slug"),
    permalink: fmValue(block, "permalink"),
    title: fmValue(block, "title"),
    dek: fmValue(block, "dek"),
    description: fmValue(block, "description"),
    authorId: fmValue(block, "authorId"),
    silo: fmValue(block, "silo"),
    hero: fmValue(block, "hero"),
    date: fmValue(block, "date"),
  };
}

function isGuide(data) {
  return String(data.tags || "").split(/[\s,]+/).includes("guide");
}

function slugOf(data, file) {
  if (data.slug) return String(data.slug);
  if (data.permalink) return String(data.permalink).replace(/^\/+|\/+$/g, "").split("/").pop();
  return file.replace(/\\/g, "/").split("/").pop().replace(/\.md$/, "");
}

function walkMarkdown(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith("_") || entry.name === "node_modules") continue;
      walkMarkdown(abs, acc);
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      acc.push(abs);
    }
  }
  return acc;
}

function listGuides() {
  const out = [];
  for (const entry of walkMarkdown(join(ROOT, "src"))) {
    const rel = entry.slice(ROOT.length + 1);
    const data = parseFrontMatter(entry);
    if (!data || !isGuide(data)) continue;
    const slug = slugOf(data, rel);
    const permalink = data.permalink || `/${data.silo}/${slug}/`;
    out.push({
      file: rel,
      abs: entry,
      slug,
      title: String(data.title || slug),
      dek: String(data.dek || ""),
      description: String(data.description || ""),
      authorId: data.authorId || "",
      silo: data.silo || "",
      hero: data.hero || "",
      date: data.date || "",
      permalink,
      url: `${site.url}${permalink}`,
    });
  }
  return out;
}

function changedAddedMarkdown() {
  const before = process.env.GITHUB_EVENT_BEFORE || process.env.BEFORE_SHA || "";
  const after = process.env.GITHUB_SHA || "HEAD";
  if (!before || /^0+$/.test(before)) {
    try {
      execSync("git rev-parse HEAD~1", { cwd: ROOT, stdio: "ignore" });
    } catch {
      return [];
    }
    const out = execSync("git diff --name-only --diff-filter=A HEAD~1 HEAD", { cwd: ROOT, encoding: "utf8" });
    return out.split("\n").map((s) => s.trim()).filter((s) => s.startsWith("src/") && s.endsWith(".md"));
  }
  try {
    const out = execSync(`git diff --name-only --diff-filter=A ${JSON.stringify(before)} ${JSON.stringify(after)}`, {
      cwd: ROOT,
      encoding: "utf8",
    });
    return out.split("\n").map((s) => s.trim()).filter((s) => s.startsWith("src/") && s.endsWith(".md"));
  } catch (err) {
    log(`Could not diff added files: ${err.message}`);
    return [];
  }
}

function requestedSlugs() {
  const raw = (process.env.ONLY_SLUGS || process.env.INPUT_ONLY || "").trim();
  if (!raw) return [];
  return raw.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
}

function publicImageCandidates(article) {
  const slug = article.slug;
  const hero = article.hero || `/assets/images/guide-${slug}`;
  const paths = [
    `/assets/images/articles/${slug}.jpg`,
    `${hero}-1600.jpg`,
    `${hero}.jpg`,
  ];
  const seen = new Set();
  return paths.filter((p) => {
    if (!p || seen.has(p)) return false;
    seen.add(p);
    return existsSync(join(ROOT, "src", p.replace(/^\//, "")));
  }).map((p) => `${site.url}${p}`);
}

async function waitForUrl(url, timeoutMs = 180_000) {
  const started = Date.now();
  let last = 0;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url, {
        redirect: "follow",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      });
      last = response.status;
      const type = response.headers.get("content-type") || "";
      if (response.ok && /image\/(jpeg|jpg|png)/i.test(type)) return true;
      if (response.ok && url.endsWith(".jpg") && !/text\/html/i.test(type)) return true;
    } catch {
      last = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 8000));
  }
  throw new Error(`Public image was not reachable as JPEG/PNG within timeout (last status ${last}): ${url}`);
}

async function waitForPage(url, timeoutMs = 600_000) {
  // Facebook scrapes the link as soon as it is posted; wait until the article is live so nobody lands on the 404 page.
  const started = Date.now();
  let last = 0;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url, { redirect: "follow", headers: { "Cache-Control": "no-cache", Pragma: "no-cache" } });
      last = response.status;
      if (response.ok) return true;
    } catch {
      last = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 15000));
  }
  throw new Error(`Article page was not live within timeout (last status ${last}): ${url}`);
}

function captionFor(article) {
  const dek = article.dek.replace(/\s+/g, " ").trim();
  const title = article.title.replace(/\s+/g, " ").trim();
  const lead = dek && dek.length <= 240 ? dek : title;
  return `${lead}\n\nRead the guide: ${article.url}`;
}

async function postFacebook(account, article, message) {
  const created = await graph("POST", `/${account.pageId}/feed`, {
    token: account.token,
    form: { message, link: article.url },
  });
  const id = created.id;
  const postId = id.includes("_") ? id.split("_").slice(1).join("_") : id;
  const url = `https://www.facebook.com/${account.pageId}/posts/${postId}`;
  return { id, url };
}

async function waitForContainer(creationId, token) {
  const started = Date.now();
  while (Date.now() - started < 120_000) {
    const status = await graph("GET", `/${creationId}`, {
      token,
      params: { fields: "status_code,status" },
    });
    const code = status.status_code || status.status;
    if (!code || code === "FINISHED" || code === "PUBLISHED") return;
    if (code === "ERROR" || code === "EXPIRED") {
      throw new Error(`Instagram container ${creationId} ended with ${code}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }
}

async function postInstagram(account, article, { imageUrl, caption }) {
  if (!account.igId) throw new Error("Instagram business account id is missing");
  const created = await graph("POST", `/${account.igId}/media`, {
    token: account.token,
    form: { image_url: imageUrl, caption },
  });
  const creationId = created.id;
  if (!creationId) throw new Error("Instagram media container did not return an id");
  await waitForContainer(creationId, account.token);
  const published = await graph("POST", `/${account.igId}/media_publish`, {
    token: account.token,
    form: { creation_id: creationId },
  });
  const id = published.id;
  let url = null;
  try {
    const meta = await graph("GET", `/${id}`, { token: account.token, params: { fields: "permalink,id,shortcode" } });
    if (meta.permalink) url = meta.permalink;
    else if (meta.shortcode) url = `https://www.instagram.com/p/${meta.shortcode}/`;
  } catch {
    url = null;
  }
  return { id, url, creationId };
}

function entryFor(article, logData) {
  return (logData.posts || []).find((row) => row.slug === article.slug && row.site === SITE_HOST);
}

async function postArticle(article, accounts, logData) {
  const author = byId[article.authorId];
  if (!author) throw new Error(`Unknown or missing authorId "${article.authorId}" on ${article.file}`);
  const account = accounts[article.authorId];
  if (!account) throw new Error(`No configured Meta account for ${article.authorId}`);

  const existing = entryFor(article, logData) || {
    site: SITE_HOST,
    slug: article.slug,
    url: article.url,
    authorId: article.authorId,
    facebook: null,
    instagram: null,
    siteFacebook: null,
    siteInstagram: null,
  };

  const caption = captionFor(article);
  const images = publicImageCandidates(article);
  if (!images.length) throw new Error(`No public JPEG found for ${article.slug} (looked for articles/${article.slug}.jpg and ${article.hero}-1600.jpg)`);
  const imageUrl = images[0];

  const result = { ...existing, url: article.url, authorId: article.authorId };

  if (DRY_RUN) {
    log(`DRY RUN ${article.slug} by ${author.name}: FB+IG caption, image ${imageUrl}`);
    return { changed: false, result, dry: true };
  }

  if (!result.facebook?.id || (!result.siteFacebook?.id && accounts.site?.pageId)) {
    await waitForPage(article.url);
  }

  let destinationsPosted = 0;
  const paceDestination = async () => {
    if (destinationsPosted > 0) await pace("between destinations", DEST_GAP_SEC[0], DEST_GAP_SEC[1]);
    destinationsPosted += 1;
  };

  if (!result.facebook?.id) {
    await paceDestination();
    result.facebook = await postFacebook(account, article, caption);
    log(`Facebook (${author.name}): ${result.facebook.id} ${result.facebook.url}`);
  } else {
    log(`Facebook already posted for ${article.slug}: ${result.facebook.id}`);
  }

  if (!result.instagram?.id) {
    await paceDestination();
    await waitForUrl(imageUrl);
    result.instagram = await postInstagram(account, article, { imageUrl, caption });
    log(`Instagram (${author.name}): ${result.instagram.id} ${result.instagram.url || ""}`.trim());
  } else {
    log(`Instagram already posted for ${article.slug}: ${result.instagram.id}`);
  }

  const skipSite = /^(1|true|yes)$/i.test(String(process.env.SKIP_SITE_POSTS || ""));
  const siteAcct = skipSite ? null : accounts.site;
  if (skipSite) {
    log("Site Facebook/Instagram skipped for this run (author pages only).");
  } else if (siteAcct?.pageId && siteAcct?.token) {
    if (!result.siteFacebook?.id) {
      await paceDestination();
      result.siteFacebook = await postFacebook(siteAcct, article, caption);
      log(`Site Facebook: ${result.siteFacebook.id} ${result.siteFacebook.url}`);
    }
    if (siteAcct.igId && !result.siteInstagram?.id) {
      await paceDestination();
      await waitForUrl(imageUrl);
      result.siteInstagram = await postInstagram({ ...siteAcct }, article, { imageUrl, caption });
      log(`Site Instagram: ${result.siteInstagram.id} ${result.siteInstagram.url || ""}`.trim());
    }
  } else {
    log("Site Facebook/Instagram not configured yet; skipped.");
  }

  result.postedAt = new Date().toISOString();
  return { changed: true, result };
}

function upsertLog(logData, result) {
  const posts = logData.posts || [];
  const idx = posts.findIndex((row) => row.slug === result.slug && row.site === result.site);
  if (idx >= 0) posts[idx] = result;
  else posts.push(result);
  logData.posts = posts;
}

function isFullyPosted(article, logData, accounts) {
  const existing = entryFor(article, logData);
  if (!existing?.facebook?.id || !existing?.instagram?.id) return false;
  const siteReady = accounts.site?.pageId && accounts.site?.token;
  if (!siteReady) return true;
  return Boolean(existing.siteFacebook?.id && (!accounts.site.igId || existing.siteInstagram?.id));
}

async function main() {
  const accounts = loadAccounts();
  const missing = ["emma-collins", "nate-brooks"].filter((id) => !accounts[id]);
  if (missing.length) {
    throw new Error(`Missing Meta page tokens for: ${missing.join(", ")}. Set META_EMMA_* and META_NATE_* secrets (page id, page token, ig id).`);
  }
  log(`Loaded Meta accounts for Emma and Nate${accounts.site ? " and the site page" : " (site page empty)"}.`);

  const guides = listGuides();
  const slugs = requestedSlugs();
  let selected;
  const backfill = /^(1|true|yes)$/i.test(String(process.env.BACKFILL || ""));
  if (backfill && !slugs.length) {
    const planPath = join(ROOT, "scripts/social/backfill-plan.json");
    if (!existsSync(planPath)) throw new Error("BACKFILL is set but scripts/social/backfill-plan.json is missing");
    const plan = JSON.parse(readFileSync(planPath, "utf8"));
    const tz = plan.timezone || "America/Fortaleza";
    const today = (process.env.BACKFILL_DATE || new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()));
    const slot = String(process.env.BACKFILL_SLOT || "").trim();
    if (!slot) throw new Error("BACKFILL_SLOT is required (1-4)");
    if (!PACING.backfillSlots.includes(Number(slot))) {
      log(`Backfill: ${SITE_HOST} posts backlog only in slots ${PACING.backfillSlots.join(", ")} (shared author accounts); slot ${slot} skipped.`);
      return;
    }
    const logDataBackfill = loadLog();
    let slugsForSlot = ((plan.days || {})[today] || {})[slot] || [];
    // A planned slug whose author already hit today's backlog cap waits for
    // a later slot; the queue then moves to the oldest eligible article.
    slugsForSlot = slugsForSlot.filter((slug) => {
      const guide = guides.find((g) => g.slug === slug);
      return guide && !isFullyPosted(guide, logDataBackfill, accounts) && backlogEligible(guide, guides, logDataBackfill);
    });
    if (!slugsForSlot.length) {
      // The dated plan has ended, but guides kept piling up unposted (the
      // autowriter commits with the workflow token, which does not trigger
      // the push workflow). Drain the whole backlog oldest first, one per
      // slot, respecting the posted log and the per-author daily caps.
      const unposted = guides
        .filter((g) => !isFullyPosted(g, logDataBackfill, accounts))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      // Cap is 2 backlog per author per day; only when the whole remaining
      // queue belongs to one author may that author take a third, so a
      // one-author tail does not crawl. If both authors still have queue
      // but hit today's caps, the slot holds until tomorrow.
      const oneAuthorQueue = unposted.length > 0 && unposted.every((g) => g.authorId === unposted[0].authorId);
      const oldest = unposted.find((g) => backlogEligible(g, guides, logDataBackfill))
        || (oneAuthorQueue
          ? unposted.find((g) => backlogEligible(g, guides, logDataBackfill, MAX_BACKLOG_PER_AUTHOR_PER_DAY + 1))
          : null);
      if (!oldest) {
        log(unposted.length
          ? `Backfill ${today} slot ${slot}: ${unposted.length} article(s) still unposted, but both authors hit today's backlog cap; holding until tomorrow.`
          : `Backfill: no ${SITE_HOST} articles planned for ${today} slot ${slot}, and none unposted.`);
        return;
      }
      slugsForSlot = [oldest.slug];
      log(`Backfill fallback ${today} slot ${slot}: oldest unposted ${oldest.slug} (${unposted.length} in backlog)`);
    }
    slugs.push(...slugsForSlot);
    log(`Backfill ${today} slot ${slot}: ${slugsForSlot.join(", ")}`);
  }
  if (slugs.length) {
    selected = slugs.map((slug) => {
      const hit = guides.find((g) => g.slug === slug);
      if (!hit) throw new Error(`No published guide matches slug ${slug}`);
      return hit;
    });
  } else if (process.env.GITHUB_ACTIONS && process.env.GITHUB_EVENT_NAME === "workflow_dispatch") {
    log("workflow_dispatch with no slugs; nothing to post.");
    return;
  } else {
    const added = new Set(changedAddedMarkdown());
    const fresh = guides.filter((g) => added.has(g.file));
    log(`New guide files in this push: ${fresh.map((g) => g.slug).join(", ") || "(none)"}`);
    // Retry recent guides that are not fully in the posted log, so a failed
    // run (e.g. hero JPEG missing, 2026-12-14..16) is not lost forever.
    // At most one retry per push run and only while the author is under
    // today's backlog cap; the scheduled backfill drains the rest. The
    // posted log still prevents duplicates.
    const logDataRetry = loadLog();
    const cutoff = Date.now() - 10 * 24 * 60 * 60 * 1000;
    const retry = guides
      .filter((g) => !fresh.includes(g))
      .filter((g) => {
        const t = Date.parse(g.date || "");
        return Number.isFinite(t) && t >= cutoff && !isFullyPosted(g, logDataRetry, accounts)
          && backlogEligible(g, guides, logDataRetry);
      })
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .slice(0, 1);
    if (retry.length) log(`Retrying recent unposted guide: ${retry[0].slug}`);
    selected = [...fresh, ...retry];
    if (selected.length > MAX_ARTICLES_PER_PUSH_RUN) {
      const deferred = selected.slice(MAX_ARTICLES_PER_PUSH_RUN);
      log(`Pacing: deferring ${deferred.map((g) => g.slug).join(", ")} to a later run (max ${MAX_ARTICLES_PER_PUSH_RUN} articles per push run).`);
      selected = selected.slice(0, MAX_ARTICLES_PER_PUSH_RUN);
    }
  }

  const logData = loadLog();
  const pending = selected.filter((g) => !isFullyPosted(g, logData, accounts));
  if (pending.length && !slugs.length) {
    // Push-triggered runs have no requested slugs; manual runs skip the
    // start delay because a human asked for those posts now.
    await pace("site start offset", PACING.pushDelayMin[0] * 60, PACING.pushDelayMin[1] * 60);
  } else if (pending.length && backfill) {
    await pace("site start offset", PACING.backfillDelayMin[0] * 60, PACING.backfillDelayMin[1] * 60);
  }
  let changed = false;
  let failures = 0;
  let articlesPosted = 0;
  for (const article of selected) {
    const existing = entryFor(article, logData);
    if (existing?.facebook?.id && existing?.instagram?.id) {
      const siteReady = accounts.site?.pageId && accounts.site?.token;
      const siteDone = !siteReady || (existing.siteFacebook?.id && (!accounts.site.igId || existing.siteInstagram?.id));
      if (siteDone) {
        log(`Skipping ${article.slug}; already in the posted log.`);
        continue;
      }
    }
    if (articlesPosted > 0) await pace("between articles", ARTICLE_GAP_SEC[0], ARTICLE_GAP_SEC[1]);
    articlesPosted += 1;
    try {
      const posted = await postArticle(article, accounts, logData);
      if (posted.result) {
        upsertLog(logData, posted.result);
        if (posted.changed) changed = true;
      }
    } catch (err) {
      failures += 1;
      log(`FAILED ${article.slug}: ${redact(err.message || err)}`);
    }
  }

  if (changed && !DRY_RUN) saveLog(logData);
  if (failures) process.exitCode = 1;
}

main().catch((err) => {
  console.error(redact(err.message || err));
  process.exit(1);
});
