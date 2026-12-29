// Maps source files (src/**/*.md|njk) to the URLs they publish, and works out
// which URLs disappeared or moved between two git states. Used by
// scripts/seo/redirects.mjs (--update) and scripts/indexnow.mjs.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SITE_URL, isStoryUrl } from "./lib.mjs";

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
}

export function gitOk(args) {
  try { git(args); return true; } catch { return false; }
}

export function showAt(ref, file) {
  try { return git(["show", `${ref}:${file}`]); } catch { return null; }
}

function frontMatter(text) {
  const match = String(text).match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return match ? match[1] : null;
}

function unquote(value) {
  return String(value).trim().replace(/^["']|["']$/g, "");
}

/**
 * URLs a source file publishes: [pageUrl, storyUrl?]. Pages whose permalink is
 * templated (pagination) or that opt out of the sitemap return [].
 */
export function urlsForSource(file, text) {
  if (!/^src\/.+\.(md|njk)$/.test(file)) return [];
  if (file.split("/").some((part) => part.startsWith("_"))) return [];
  const fm = frontMatter(text);
  if (fm === null) return [];
  if (/^sitemap:\s*false\s*$/m.test(fm)) return [];
  let pageUrl = "";
  const permalink = fm.match(/^permalink:\s*(.+)$/m);
  if (permalink) {
    const value = unquote(permalink[1]);
    if (value.includes("{{") || value === "false") return [];
    if (!value.startsWith("/") || !value.endsWith("/")) return [];
    pageUrl = value;
  } else {
    const rel = file.replace(/^src\//, "").replace(/\.(md|njk)$/, "");
    pageUrl = rel === "index" ? "/" : `/${rel.replace(/\/index$/, "")}/`;
  }
  const urls = [pageUrl];
  const storyBlock = fm.match(/^story:\s*\r?\n((?:[ \t]+.*\r?\n?)+)/m);
  if (storyBlock) {
    const slug = storyBlock[1].match(/^[ \t]+slug:\s*(.+)$/m);
    if (slug && /^[ \t]+pages:/m.test(storyBlock[1])) urls.push(`/stories/${unquote(slug[1])}/`);
  }
  return urls;
}

function nameStatus(args) {
  const out = git(["diff", "-M75%", "--name-status", ...args]);
  return out.split("\n").filter(Boolean).map((line) => {
    const [status, a, b] = line.split("\t");
    return { status: status[0], from: a, to: b || a };
  });
}

function movesFromEntries(entries, base, readNew) {
  const moves = [];
  for (const { status, from, to } of entries) {
    if (status === "A") continue;
    const oldText = showAt(base, from);
    if (oldText === null) continue;
    const oldUrls = urlsForSource(from, oldText);
    if (!oldUrls.length) continue;
    const newText = status === "D" ? null : readNew(to);
    const newUrls = newText === null ? [] : urlsForSource(to, newText);
    // Pair article/page→article/page and story→story explicitly so moves never
    // cross between articles and Web Stories; deleted files have no target.
    const oldPage = oldUrls.find((url) => !isStoryUrl(url)) || null;
    const oldStory = oldUrls.find((url) => isStoryUrl(url)) || null;
    const newPage = newUrls.find((url) => !isStoryUrl(url)) || null;
    const newStory = newUrls.find((url) => isStoryUrl(url)) || null;
    const newFile = status === "D" ? null : to;
    if (oldPage && !newUrls.includes(oldPage)) {
      moves.push({ from: oldPage, to: newPage, file: from, newFile });
    }
    if (oldStory && !newUrls.includes(oldStory)) {
      moves.push({ from: oldStory, to: newStory, file: from, newFile });
    }
  }
  return moves;
}

/** Moves between `base` and the working tree (renames, permalink edits, deletions). */
export function movesSince(base = "HEAD") {
  const entries = nameStatus([base]);
  return movesFromEntries(entries, base, (file) => {
    const path = join(ROOT, file);
    return existsSync(path) ? readFileSync(path, "utf8") : null;
  });
}

function redirectSources(text) {
  if (!text) return [];
  try {
    return (JSON.parse(text).redirects || [])
      .filter((r) => r.source && !r.has && !r.missing && /^\/[A-Za-z0-9\-_/]*$/.test(r.source))
      .map((r) => r.source);
  } catch { return []; }
}

/**
 * Absolute URLs that stopped existing (or were newly redirected) between two
 * commits: deleted/renamed/re-permalinked articles and stories, plus sources of
 * redirects added to vercel.json. Returns [] if the base commit is unavailable.
 */
export function removedUrlsBetween(base = "HEAD~1", head = "HEAD") {
  if (!gitOk(["rev-parse", "--verify", `${base}^{commit}`])) return [];
  const entries = nameStatus(["--diff-filter=ADMR", base, head, "--", "src"]);
  const beforeUrls = new Set();
  const afterUrls = new Set();
  for (const { status, from, to } of entries) {
    if (status !== "A") {
      const oldText = showAt(base, from);
      if (oldText !== null) for (const url of urlsForSource(from, oldText)) beforeUrls.add(url);
    }
    if (status !== "D") {
      const newText = showAt(head, to);
      if (newText !== null) for (const url of urlsForSource(to, newText)) afterUrls.add(url);
    }
  }
  const urls = new Set([...beforeUrls].filter((url) => !afterUrls.has(url)));
  const before = new Set(redirectSources(showAt(base, "vercel.json")));
  for (const source of redirectSources(showAt(head, "vercel.json"))) {
    if (!before.has(source) && !/\.[A-Za-z0-9]+$/.test(source)) {
      const normalized = source.endsWith("/") ? source : `${source}/`;
      if (!afterUrls.has(normalized)) urls.add(normalized);
    }
  }
  return [...urls].sort().map((path) => SITE_URL + path);
}
