import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
export const QUEUE_PATH = join(HERE, "queue.json");
export const PRODUCTS_PATH = join(ROOT, "src", "_data", "products.js");
export const SRC_PATH = join(ROOT, "src");
export const SEEDS_PATH = join(HERE, "coverage-seeds.json");

export const MIN_TODO = 3;
export const REFILL_BATCH = 3;
export const ROTATE_EVERY = 9;

export function loadQueue() {
  return JSON.parse(readFileSync(QUEUE_PATH, "utf8"));
}

export function writeQueue(queue) {
  const body = `{\n  "_readme": ${JSON.stringify(queue._readme)},\n  "items": [\n${queue.items.map((x) => `    ${JSON.stringify(x)}`).join(",\n")}\n  ]\n}\n`;
  writeFileSync(QUEUE_PATH, body);
}

export async function loadProducts() {
  const url = new URL(`file://${PRODUCTS_PATH}?t=${Date.now()}`);
  const mod = await import(url.href);
  return mod.default;
}

export function normalize(s) {
  return String(s || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function slugify(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function extractFrontMatter(text) {
  if (!text.startsWith("---")) return { fm: "", body: text, date: "" };
  const end = text.indexOf("\n---", 3);
  if (end < 0) return { fm: "", body: text, date: "" };
  const fm = text.slice(3, end + 1);
  const body = text.slice(end + 4);
  const dateMatch = fm.match(/^(?:updated|date):\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/m);
  return { fm, body, date: dateMatch ? dateMatch[1] : "" };
}

function storyProduct(fm) {
  const story = fm.match(/^story:\n([\s\S]*?)(?=^\S|\Z)/m);
  const block = story ? story[1] : fm;
  const m = block.match(/^\s+product:\s*([A-Za-z0-9_-]+)\s*$/m);
  return m ? m[1] : "";
}

function listMarkdown(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".") || name === "node_modules" || name === "_site") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) listMarkdown(full, out);
    else if (name.endsWith(".md")) out.push(full);
  }
  return out;
}

function productKeysInArticle(fm, body, known) {
  const keys = new Set();
  const story = storyProduct(fm);
  if (story && known.has(story)) keys.add(story);
  const re = /\{%\s*product\s+"([A-Za-z0-9_-]+)"\s*%\}/g;
  let m;
  while ((m = re.exec(body))) {
    if (known.has(m[1])) keys.add(m[1]);
  }
  return keys;
}

export function collectCoverage(products, queue) {
  const known = new Set(Object.keys(products));
  const files = existsSync(SRC_PATH) ? listMarkdown(SRC_PATH) : [];
  const published = {};
  for (const key of known) published[key] = [];

  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const { fm, body, date } = extractFrontMatter(text);
    const keys = productKeysInArticle(fm, body, known);
    for (const key of keys) {
      published[key].push({ file, date });
    }
  }

  const todo = {};
  const pending = {};
  const lastDone = {};
  for (const key of known) {
    todo[key] = [];
    pending[key] = [];
  }
  for (const item of queue.items || []) {
    const key = item.product;
    if (!key || !known.has(key)) continue;
    if (item.status === "todo") todo[key].push(item);
    else if (item.status === "pending") pending[key].push(item);
    else if (item.status === "done") {
      const d = item.date || "";
      if (d && (!lastDone[key] || d > lastDone[key])) lastDone[key] = d;
    }
  }

  const rows = [];
  for (const key of Object.keys(products)) {
    const product = products[key];
    const pubs = published[key] || [];
    const lastPub = pubs.reduce((max, p) => (p.date && p.date > max ? p.date : max), "");
    const last = [lastPub, lastDone[key] || ""].filter(Boolean).sort().at(-1) || "";
    const todoCount = (todo[key] || []).length;
    const publishedCount = pubs.length;
    const held = Boolean(product.coverageHold);
    rows.push({
      key,
      name: product.name || key,
      published: publishedCount,
      todo: todoCount,
      pending: (pending[key] || []).length,
      total: publishedCount + todoCount,
      lastCoverage: last,
      hold: held,
      holdReason: product.coverageHoldReason || "",
      todos: todo[key] || [],
      articles: pubs,
    });
  }
  rows.sort((a, b) => a.key.localeCompare(b.key));
  return { rows, published, todo, pending };
}

export function formatCoverageTable(rows) {
  const col = (s, n) => {
    const str = String(s ?? "");
    return str.length >= n ? str.slice(0, n) : str + " ".repeat(n - str.length);
  };
  const lines = [
    `${col("product", 16)}${col("published", 12)}${col("todo", 8)}${col("pub+todo", 10)}${col("last", 14)}status`,
  ];
  for (const row of rows) {
    let status = "ok";
    if (row.hold) status = `HOLD${row.total === 0 ? " (no articles yet)" : ""}`;
    else if (row.total === 0) status = "MISSING";
    else if (row.todo < MIN_TODO) status = `low todo (min ${MIN_TODO})`;
    lines.push(
      `${col(row.key, 16)}${col(row.published, 12)}${col(row.todo, 8)}${col(row.total, 10)}${col(row.lastCoverage || "—", 14)}${status}`,
    );
  }
  return lines.join("\n");
}

export async function googleSuggest(q) {
  const url = new URL("https://suggestqueries.google.com/complete/search");
  url.searchParams.set("client", "firefox");
  url.searchParams.set("hl", "en");
  url.searchParams.set("gl", "us");
  url.searchParams.set("q", q);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      console.warn(`Google Autocomplete HTTP ${res.status} for "${q}"`);
      return [];
    }
    const data = await res.json();
    if (Array.isArray(data) && Array.isArray(data[1])) return data[1].map((s) => String(s));
  } catch (err) {
    console.warn(`Google Autocomplete failed for "${q}": ${err.message || err}`);
  }
  return [];
}

export function keywordTaken(keyword, queue, extra = []) {
  const key = normalize(keyword);
  if (!key) return true;
  for (const item of queue.items || []) {
    if (item.keyword && normalize(item.keyword) === key) return true;
  }
  for (const k of extra) {
    if (normalize(k) === key) return true;
  }
  return false;
}

export function loadSeeds() {
  if (!existsSync(SEEDS_PATH)) return {};
  return JSON.parse(readFileSync(SEEDS_PATH, "utf8"));
}

export function nowCheckedAt() {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.000-03:00`;
}

export function uniqueId(base, queue) {
  const used = new Set((queue.items || []).map((i) => i.id));
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

export function findClusterMeta(queue, productKey) {
  const items = (queue.items || []).filter((i) => i.product === productKey && i.cluster);
  if (!items.length) {
    return { cluster: `${productKey}-coverage`, pillar: null, silo: "outdoor" };
  }
  const pillar = items.find((i) => i.role === "pillar") || items[0];
  return {
    cluster: pillar.cluster,
    pillar: pillar.role === "pillar" ? pillar.id : pillar.pillar || pillar.id,
    silo: pillar.silo || "outdoor",
  };
}

export function pillarIsDone(queue, pillarId) {
  if (!pillarId) return true;
  const pillar = (queue.items || []).find((i) => i.id === pillarId);
  return !pillar || pillar.status === "done";
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function suggestExactOrClose(seed) {
  const suggestions = await googleSuggest(seed);
  await sleep(300);
  const exact = suggestions.find((s) => normalize(s) === normalize(seed));
  if (exact) return { keyword: seed, suggestions };
  const close = suggestions.find((s) => {
    const n = normalize(s);
    const k = normalize(seed);
    return n === k || n.startsWith(k) || k.startsWith(n) || n.includes(k);
  });
  if (close) return { keyword: close, suggestions };
  return { keyword: null, suggestions };
}
