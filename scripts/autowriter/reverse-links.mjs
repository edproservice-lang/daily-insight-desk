import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(import.meta.dirname, "..", "..");
const ES = ROOT && existsContent();

function existsContent() {
  try { readdirSync(join(import.meta.dirname, "..", "..", "content", "articulos")); return true; }
  catch { return false; }
}

const STOP = new Set(("the and for with your you how what when which that this from are can into does is vs best guide guides " +
  "worth it why who before after more about should have has not use using way ways tips right fits fit choose " +
  "para como con que una unos unas del las los por tus tu sin mas más qué cómo guía guia sobre entre este esta " +
  "hacer puede puedes cuando donde cada todo toda").split(/\s+/));

function normalize(s) {
  return String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
function tokens(s) {
  const out = new Set();
  for (let w of normalize(s).split(/[^a-z0-9]+/)) {
    if (w.length < 3 || STOP.has(w)) continue;
    if (w === "leaves") w = "leaf";
    else if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
    else if (w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    out.add(w);
  }
  return out;
}
let weights = new Map();
function overlap(a, b) {
  let n = 0;
  for (const x of a) if (b.has(x)) n += weights.get(x) || 1;
  return n;
}
function scalar(v) {
  v = String(v || "").trim();
  if (v.startsWith('"') && v.endsWith('"')) {
    try { return JSON.parse(v); } catch { return v.slice(1, -1); }
  }
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name.startsWith("_") || e.name === "assets" ? [] : walk(p);
    return p.endsWith(".md") ? [p] : [];
  });
}
function parse(file) {
  const raw = readFileSync(file, "utf8");
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) return null;
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const f = line.match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/);
    if (f) data[f[1]] = scalar(f[2]);
  }
  if (data.draft === "true") return null;
  if (!ES && data.tags !== "guide") return null;
  const url = ES ? data.href : data.permalink;
  if (!url || !url.startsWith("/") || url.startsWith("//")) return null;
  if (ES && /^\/(suenozen|calma-mente|paz-diaria|mostrador-whatsapp)\/?$/.test(url)) return null;
  const body = raw.slice(m[0].length);
  return {
    file: resolve(file), raw, prefix: m[0], body, data, url,
    title: data.title || "",
    date: String(ES ? data.datePublished : data.date || "").slice(0, 10),
    category: ES ? data.cluster : data.silo,
    cluster: ES ? data.cluster : data.cluster,
  };
}
function load() {
  return walk(join(ROOT, ES ? "content/articulos" : "src")).map(parse).filter(Boolean);
}
function hasLink(source, target) {
  const re = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const m of source.body.matchAll(re)) {
    if (m[0].startsWith("!")) continue;
    let href = m[1].split("#")[0];
    if (/^https?:\/\//.test(href)) {
      try {
        const u = new URL(href);
        if (!["dailyinsightdesk.com", "dispatchcove.com", "www.clavepractica.com"].includes(u.hostname)) continue;
        href = u.pathname;
      } catch { continue; }
    }
    if (href === target.url) return true;
  }
  return false;
}
function paragraphs(a) {
  const lines = a.body.split("\n");
  const out = [];
  let section = "";
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].replace(/\r$/, "");
    if (/^\s*(?:```|~~~)/.test(t)) { fence = !fence; continue; }
    if (fence) continue;
    if (/^#{1,6}\s/.test(t)) { section = t.replace(/^#+\s*/, ""); continue; }
    if (/sources|references|fuentes|referencias|faq|preguntas frecuentes|dudas frecuentes|frequently asked|additional resources|disclaimer|aviso|who it.*not|not ideal|para qui[eé]n no/i.test(section)) continue;
    if (t.length < 120 || !/[a-z0-9\u00c0-\u017f]/.test(t)) continue;
    if (!/^[A-Z\u00c0-\u00dd]/.test(t) || !/[.!]$/.test(t)) continue;
    if ((i > 0 && lines[i - 1].trim()) || (i + 1 < lines.length && lines[i + 1].trim())) continue;
    if (/<|\{\{|\{%|\x60|\$\$/.test(t)) continue;
    const linkCount = (t.match(/\]\(/g) || []).length;
    if (linkCount > 1) continue;
    if (/For (?:more|additional) details, (?:see|read)|Para ampliar este tema, consulta|Encontrar[aá]s m[aá]s detalles en/i.test(t)) continue;
    out.push({ i, t, section, linkCount });
  }
  return { lines, out };
}

export function ensureReverseLinks(targetFile, { minimum = 2, usage = new Map(), dryRun = false } = {}) {
  const all = load();
  const target = all.find((a) => a.file === resolve(targetFile));
  if (!target) throw new Error("Article not found for reverse links: " + targetFile);
  const existing = all.filter((a) => a.file !== target.file && a.date <= target.date && hasLink(a, target));
  if (existing.length >= minimum) return [];

  const titleTokens = tokens(target.title + " " + (target.data.keyword || ""));
  const descTokens = tokens(target.data.description || "");
  weights = new Map();
  for (const a of all) {
    for (const w of tokens(a.title + " " + (a.data.description || "") + " " + a.body)) {
      weights.set(w, (weights.get(w) || 0) + 1);
    }
  }
  for (const [w, n] of weights) weights.set(w, Math.max(0.25, Math.log((all.length + 1) / (n + 1)) / 2));
  const generic = tokens("verdict check checks practical simple easy first final best mini portable");
  for (const w of generic) weights.set(w, 0.15);
  const candidates = [];
  for (const a of all) {
    if (a.file === target.file || a.date > target.date || hasLink(a, target)) continue;
    const { lines, out } = paragraphs(a);
    if (!out.length) continue;
    const aTitle = tokens(a.title + " " + (a.data.keyword || ""));
    const aDesc = tokens(a.data.description || "");
    const aBody = tokens(a.body);
    let score = 4 * overlap(titleTokens, aTitle) + 1.5 * overlap(titleTokens, aDesc) + overlap(descTokens, aTitle);
    score += 0.8 * overlap(titleTokens, aBody);
    if (target.category && a.category === target.category) score += 5;
    if (target.cluster && a.cluster === target.cluster) score += 5;

    let best = null;
    for (const p of out) {
      const pt = tokens(p.t + " " + p.section);
      const ps = 2 * overlap(titleTokens, pt) + 0.3 * overlap(descTokens, pt) - p.linkCount * 1.5;
      if (!best || ps > best.ps) best = { ...p, ps };
    }
    score += Math.min(best.ps, 8);
    score -= (usage.get(a.file) || 0) * 3;
    if (/^(the short answer)$/i.test(best.section)) score -= 0.5;
    candidates.push({ a, lines, best, score });
  }
  candidates.sort((x, y) => y.score - x.score || x.a.file.localeCompare(y.a.file));

  const done = [];
  for (const c of candidates.slice(0, minimum - existing.length)) {
    const title = target.title.replace(/[\[\]()]/g, "").replace(/\s+/g, " ").trim();
    const link = "[" + title + "](" + target.url + ")";
    let sentence;
    if (ES) {
      sentence = done.length % 2 === 0
        ? "Para ampliar este tema, consulta la guía «" + link + "»."
        : "Encontrarás más detalles en la guía «" + link + "».";
    } else {
      sentence = done.length % 2 === 0
        ? "For more details, see our guide “" + link + "”."
        : "For another perspective, read our guide “" + link + "”.";
    }
    const ending = c.lines[c.best.i].endsWith("\r") ? "\r" : "";
    c.lines[c.best.i] = c.best.t + " " + sentence + ending;
    if (!dryRun) writeFileSync(c.a.file, c.a.prefix + c.lines.join("\n"));
    usage.set(c.a.file, (usage.get(c.a.file) || 0) + 1);
    done.push({ file: relative(ROOT, c.a.file).split(sep).join("/"), phrase: title, sentence });
  }
  return done;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const sinceArg = args.find((a) => a.startsWith("--since="));
  let targets = [];
  if (sinceArg) {
    const since = sinceArg.slice(8);
    targets = load().filter((a) => a.date >= since).sort((a, b) => a.date.localeCompare(b.date) || a.file.localeCompare(b.file)).map((a) => a.file);
  } else {
    targets = args.filter((a) => !a.startsWith("--")).map((a) => resolve(a));
  }
  if (!targets.length) {
    console.log("Usage: node scripts/autowriter/reverse-links.mjs [--dry-run] (--since=YYYY-MM-DD | article.md ...)");
  }
  const usage = new Map();
  for (const file of targets) {
    const done = ensureReverseLinks(file, { usage, dryRun });
    console.log(relative(ROOT, file) + ": " + done.length + " link(s) added");
    for (const d of done) console.log("  " + d.file + " -> " + d.sentence);
  }
}
