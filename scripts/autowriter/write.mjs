import { ensureReverseLinks } from "./reverse-links.mjs";
// Daily Insight Desk autowriter: writes N guides with Gemini (primary) and Groq (fallback).
// Usage: GEMINI_API_KEY=... GROQ_API_KEY=... node scripts/autowriter/write.mjs [count]
// FORCE_PROVIDER=groq|gemini skips the other writer (for tests).
import { readFileSync, writeFileSync, copyFileSync, readdirSync, mkdirSync, appendFileSync, mkdtempSync, rmSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { execSync, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import yaml from "js-yaml";
import { assignAuthor } from "../../src/_data/authors.js";
import { insertAffiliateBanners } from "./banner-insert.mjs";
import { storyAngle, titleSimilarity } from "./story-angle.mjs";
import { blockedMatch, skipBlockedQueueItems, writeQueueFile, BLOCK_RULE } from "./blocklist.mjs";
import { grammarTitle } from "./grammar-title.mjs";
import sharp from "sharp";

const ROOT = join(import.meta.dirname, "..", "..");
const SRC = join(ROOT, "src");
const QUEUE = join(import.meta.dirname, "queue.json");
const SUMMARY = join(import.meta.dirname, "..", "..", "autowriter-summary.md");
const KEY = (process.env.GEMINI_API_KEY || "").trim();
const MODELS = (process.env.GEMINI_MODELS || "gemini-3.8-flash,gemini-3.5-flash,gemini-3.7-flash,gemini-flash-latest").split(",").map((s) => s.trim()).filter(Boolean);
const LITE = (process.env.GEMINI_LITE_MODELS || "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.5-flash").split(",").map((x) => x.trim()).filter(Boolean);
const COUNT = Number(process.argv[2] || process.env.ARTICLES || 1);
const GROQ_KEY = (process.env.GROQ_API_KEY || "").trim();
const GROQ_MODELS = (process.env.GROQ_MODELS || "openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b").split(",").map((s) => s.trim()).filter(Boolean);
const FORCE_PROVIDER = (process.env.FORCE_PROVIDER || "").trim().toLowerCase();
// Free-tier gpt-oss models: 8K TPM / 200K TPD. One long article draft can fill a minute.
const GROQ_TPM = Math.max(1000, Number(process.env.GROQ_TPM || 8000) || 8000);
const GROQ_RATE_BUDGET_MS = Math.max(30_000, Number(process.env.GROQ_RATE_BUDGET_MS || 180_000) || 180_000);
const UA = "DailyInsightDeskBot/1.0 (+https://dailyinsightdesk.com/contact/)";
const TEST_PIXABAY = process.argv[2] === "--test-pixabay";
function loadPixabayKey() {
  const fromEnv = (process.env.PIXABAY_API_KEY || "").trim();
  if (fromEnv) return fromEnv;
  if (TEST_PIXABAY) {
    const p = join(process.env.HOME || "", ".secrets", "pixabay_api_key");
    if (existsSync(p)) return readFileSync(p, "utf8").trim();
  }
  return "";
}
const PIXABAY = loadPixabayKey();
const PEXELS = (process.env.PEXELS_API_KEY || "").trim(); // dormant; Pexels paused new API keys
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
// Article body length (words): drafts outside this range are rejected and
// retried with instructions (repair, then full redraft). Prompt aims 1,900-2,300.
const MIN_WORDS = 1750;
const MAX_WORDS = 2510;
const AFFIL_HOSTS = ["clickrtrckr.com", "clickomundo.com", "treejammer.com", "tricklyn.com", "flatmountains.com", "pixlbonk.com"];

if (!TEST_PIXABAY) {
  if (FORCE_PROVIDER === "groq" && !GROQ_KEY) { console.error("GROQ_API_KEY is missing"); process.exit(1); }
  else if (FORCE_PROVIDER === "gemini" && !KEY) { console.error("GEMINI_API_KEY is missing"); process.exit(1); }
  else if (!FORCE_PROVIDER && !KEY && !GROQ_KEY) { console.error("GEMINI_API_KEY is missing (and no GROQ_API_KEY fallback)"); process.exit(1); }
}
const T0 = Date.now();
const log = (...a) => console.log(`[autowriter +${Math.round((Date.now() - T0) / 1000)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (cmd) => execSync(cmd, { cwd: ROOT, stdio: "pipe", encoding: "utf8", maxBuffer: 64 << 20 });
// Leave headroom under the 60-minute GitHub Actions job limit. One topic also
// has a cap so a retry loop cannot burn the whole run.
const JOB_LIMIT_MS = Math.max(10 * 60_000, Number(process.env.AUTOWRITER_JOB_MS || 50 * 60_000) || 50 * 60_000);
const ARTICLE_LIMIT_MS = Math.max(3 * 60_000, Number(process.env.AUTOWRITER_ARTICLE_MS || 16 * 60_000) || 16 * 60_000);
// Per-request cap: a hung Gemini call used to run up to 600s (one 503 took ~9 min).
const GEMINI_CURL_MAX_SEC = Math.max(60, Number(process.env.GEMINI_CURL_TIMEOUT || 240) || 240);
let articleDeadline = 0;
function jobRemainingMs() {
  return JOB_LIMIT_MS - (Date.now() - T0);
}
function remainingMs() {
  const caps = [jobRemainingMs()];
  if (articleDeadline) caps.push(articleDeadline - Date.now());
  return Math.min(...caps);
}
function budgetMessage() {
  if (articleDeadline && Date.now() >= articleDeadline) return "article time budget exceeded";
  if (Date.now() - T0 >= JOB_LIMIT_MS) return "job time budget exceeded";
  return "";
}
function assertBudget(where) {
  const msg = budgetMessage();
  if (msg) throw Object.assign(new Error(`${where}: ${msg}`), { budget: true });
}

function slugify(value) {
  return String(value).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// ---------- site inventory ----------
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name.startsWith("_") || e.name === "assets" ? [] : walk(join(dir, e.name))) : [join(dir, e.name)]);
}
function readGuide(file) {
  const raw = readFileSync(file, "utf8");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return null;
  const data = yaml.load(m[1]);
  if (!data || data.tags !== "guide") return null;
  return { file, raw, fm: m[1], body: m[2], data, url: data.permalink };
}
const guides = () => walk(SRC).filter((f) => f.endsWith(".md")).map(readGuide).filter(Boolean);
const productsMod = await import(join(SRC, "_data", "products.js") + `?t=${Date.now()}`);
const PRODUCTS = productsMod.default;
const silos = (await import(join(SRC, "_data", "silos.js"))).default;

// ---------- LLM writers (Gemini primary, Groq fallback) ----------
let GEMINI_DEAD = "";
let GROQ_DEAD = "";
const GEMINI_MODEL_503 = new Map(); // consecutive overload hits per model
const GEMINI_COOL_UNTIL = new Map(); // model -> timestamp; overload pauses a model, never bans it for the run
const GEMINI_COOLDOWN_MS = Math.max(30_000, Number(process.env.GEMINI_COOLDOWN_MS || 180_000) || 180_000);
function geminiCooling(model) { return (GEMINI_COOL_UNTIL.get(model) || 0) > Date.now(); }
function coolGeminiModel(model) {
  const hits = (GEMINI_MODEL_503.get(model) || 0) + 1;
  GEMINI_MODEL_503.set(model, hits);
  const ms = Math.min(GEMINI_COOLDOWN_MS * hits, 8 * 60_000);
  GEMINI_COOL_UNTIL.set(model, Date.now() + ms);
  log(`${model} cooling down for ${Math.round(ms / 1000)}s (overload hit ${hits}); it is retried after that`);
}
function geminiAllCooling(models = MODELS) {
  const all = [...new Set([...models, ...MODELS])];
  return all.length > 0 && all.every((m) => geminiCooling(m));
}
let GROQ_OVERLOAD_HITS = 0;
let groqLastTokens = 0;
let groqLastAt = 0;
let groqRateWaitMs = 0;
async function groqCooldown() {
  if (!groqLastTokens || !groqLastAt) return;
  const minInterval = Math.ceil((groqLastTokens / GROQ_TPM) * 60_000) + 8000;
  const wait = minInterval - (Date.now() - groqLastAt);
  if (wait > 500) {
    log(`groq cooldown ${Math.round(wait / 1000)}s to stay under ${GROQ_TPM} TPM (last call ~${groqLastTokens} tokens)`);
    await sleep(Math.min(wait, 90_000));
  }
}
function rememberGroqUsage(data, textLen) {
  const used = Number(data?.usage?.total_tokens) || Math.max(500, Math.ceil((textLen || 0) / 3) + 1500);
  groqLastTokens = used;
  groqLastAt = Date.now();
  GROQ_OVERLOAD_HITS = 0;
}
function killGroq(reason) {
  GROQ_DEAD = reason;
  return Object.assign(new Error("Groq unavailable: " + reason), { fatal: FORCE_PROVIDER === "groq" || !KEY });
}
function canUseGroq() { return Boolean(GROQ_KEY) && !GROQ_DEAD && FORCE_PROVIDER !== "gemini"; }
// Groq (8,000 TPM) writes ~900-1,500 word drafts and spends minutes on cooldowns,
// so it only writes when Gemini is unavailable, and never for more than this share of the job.
const GROQ_RUN_BUDGET_MS = Math.max(60_000, Number(process.env.GROQ_RUN_BUDGET_MS || 8 * 60_000) || 8 * 60_000);
let groqSpentMs = 0;
function geminiUsable() { return Boolean(KEY) && !GEMINI_DEAD && FORCE_PROVIDER !== "groq" && !geminiAllCooling(); }
function writerProviders() {
  if (FORCE_PROVIDER === "groq") return GROQ_KEY ? ["groq"] : [];
  if (FORCE_PROVIDER === "gemini") return KEY ? ["gemini"] : [];
  const list = [];
  if (KEY && !GEMINI_DEAD && !geminiAllCooling()) list.push("gemini");
  else if (KEY && !GEMINI_DEAD && geminiAllCooling()) log("all Gemini models are cooling down; using Groq for this attempt");
  if (GROQ_KEY && !GROQ_DEAD && !geminiUsable() && groqSpentMs < GROQ_RUN_BUDGET_MS) list.push("groq");
  return list;
}
// Robust JSON parsing for model output: fences, prose around the object,
// raw newlines/tabs inside strings, trailing commas, bad backslash escapes.
function parseModelJson(text) {
  if (text && typeof text === "object") return text;
  let s = String(text || "").replace(/^\uFEFF/, "").trim();
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  const tries = [s];
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start >= 0 && end > start) tries.push(s.slice(start, end + 1));
  for (const t of tries) {
    try { return JSON.parse(t); } catch {}
    const fixed = repairJsonText(t);
    try { return JSON.parse(fixed); } catch {}
    try { return JSON.parse(fixed.replace(/,\s*([}\]])/g, "$1")); } catch {}
  }
  return undefined;
}

function repairJsonText(src) {
  let out = "";
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (!inStr) {
      if (c === "\"") inStr = true;
      out += c;
      continue;
    }
    if (c === "\\") {
      const n = src[i + 1];
      if (n === undefined) { out += "\\\\"; continue; }
      if ('"\\/bfnrt'.includes(n)) { out += c + n; i++; continue; }
      if (n === "u" && /^[0-9a-fA-F]{4}$/.test(src.slice(i + 2, i + 6))) { out += src.slice(i, i + 6); i += 5; continue; }
      // invalid escape such as \' or \_ : keep the backslash as a literal
      out += "\\\\";
      continue;
    }
    if (c === "\"") {
      // A quote ends the string only if the next non-space char is structural.
      let j = i + 1;
      while (j < src.length && /\s/.test(src[j])) j++;
      const nx = src[j];
      if (nx === undefined || ",}]:".includes(nx)) { inStr = false; out += c; }
      else out += "\\\"";
      continue;
    }
    if (c === "\n") { out += "\\n"; continue; }
    if (c === "\r") { out += "\\r"; continue; }
    if (c === "\t") { out += "\\t"; continue; }
    if (c.charCodeAt(0) < 0x20) { out += "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"); continue; }
    out += c;
  }
  return out;
}

async function gemini(prompt, { json = true, temperature = 0.8, models = MODELS, parts = [] } = {}) {
  // curl instead of fetch: Node's fetch drops responses that take >5 min to start.
  const tmp = mkdtempSync(join(tmpdir(), "aw-"));
  const hdr = join(tmp, "h"), req = join(tmp, "req.json");
  writeFileSync(hdr, `x-goog-api-key: ${KEY}\nContent-Type: application/json\n`, { mode: 0o600 });
  writeFileSync(req, JSON.stringify({
    contents: [{ role: "user", parts: [{ text: prompt }, ...parts] }],
    generationConfig: { temperature, maxOutputTokens: 32000, ...(json ? { responseMimeType: "application/json" } : {}) },
  }));
  let lastErr = "";
  if (GEMINI_DEAD) throw Object.assign(new Error("Gemini unavailable (stopped earlier this run): " + GEMINI_DEAD), { fatal: !canUseGroq() });
  try {
    let anyModelTried = false;
    for (const model of models) {
      if (geminiCooling(model)) continue;
      anyModelTried = true;
      for (let attempt = 0; attempt < 2; attempt++) {
        assertBudget(`gemini ${model}`);
        const timeoutSec = Math.max(20, Math.min(GEMINI_CURL_MAX_SEC, Math.floor(remainingMs() / 1000) - 20));
        if (timeoutSec < 45) throw Object.assign(new Error(`gemini ${model}: not enough time left for a call`), { budget: true });
        let raw = "", code = 0;
        try {
          raw = execFileSync("curl", ["-sS", "-m", String(timeoutSec), "-H", `@${hdr}`, "--data-binary", `@${req}`, "-w", "\n%{http_code}",
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`], { encoding: "utf8", maxBuffer: 64 << 20 });
          const cut = raw.lastIndexOf("\n");
          code = Number(raw.slice(cut + 1)); raw = raw.slice(0, cut);
        } catch (e) {
          lastErr = `${model} curl failed (${String(e.message).split("\n")[0].slice(0, 120)})`;
          log(lastErr);
          coolGeminiModel(model); // hang/timeout: pause this model briefly
          break; // a hang or timeout on this model; try the next one
        }
        let data = {};
        try { data = JSON.parse(raw); } catch {}
        if (code !== 200) {
          lastErr = `${model} HTTP ${code} ${data?.error?.status || ""}`;
          log(lastErr);
          const bodyTxt = JSON.stringify(data);
          // daily quota exhausted: all models share it, so stop the whole run now
          if (code === 429 && /RESOURCE_EXHAUSTED/i.test(bodyTxt) && /per ?day|PerDay|limit: 0/i.test(bodyTxt)) {
            GEMINI_DEAD = lastErr;
            throw Object.assign(new Error("Gemini daily quota exhausted: " + lastErr), { fatal: !canUseGroq() });
          }
          if ([400, 403, 404].includes(code)) break;
          if (code === 503 || code === 429 || code === 500) {
            coolGeminiModel(model);
            await sleep(3_000);
            break; // try the next model immediately
          }
          await sleep(5000);
          continue;
        }
        const text = (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
        if (!text) { lastErr = `${model} empty response (${data.candidates?.[0]?.finishReason || "?"})`; log(lastErr); continue; }
        GEMINI_MODEL_503.set(model, 0);
        GEMINI_COOL_UNTIL.delete(model);
        log(`gemini model ${model} answered (${text.length} chars)`);
        if (!json) return { provider: "gemini", model, out: text };
        const parsed = parseModelJson(text);
        if (parsed !== undefined) return { provider: "gemini", model, out: parsed };
        lastErr = `${model} returned invalid JSON`; log(lastErr);
      }
    }
    if (!anyModelTried) {
      // Every model is cooling down: temporary, so Gemini stays enabled for later topics.
      throw Object.assign(new Error("All Gemini models cooling down after overload"), { cooldown: true, geminiUnavailable: true });
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  throw Object.assign(new Error(`All Gemini models failed: ${lastErr}`), { geminiUnavailable: geminiAllCooling() || /HTTP (503|429|500)|curl failed|cooling/.test(lastErr) });
}

function groqRetryMs(headerText, errMsg, attempt) {
  let sec = 0;
  const h = String(headerText || "").match(/retry-after:\s*(\d+)/i);
  if (h) sec = Number(h[1]);
  const m = String(errMsg || "").match(/try again in (\d+(?:\.\d+)?)\s*s/i);
  if (m) sec = Math.max(sec, Math.ceil(Number(m[1])));
  if (!sec) sec = Math.min(60, 12 * (attempt + 1));
  return Math.min(90_000, Math.max(8_000, sec * 1000));
}

async function groq(prompt, { json = true, temperature = 0.8, reasoning = "low" } = {}) {
  if (!GROQ_KEY) throw new Error("GROQ_API_KEY is missing");
  if (GROQ_DEAD) throw Object.assign(new Error("Groq unavailable (stopped earlier this run): " + GROQ_DEAD), { fatal: true });
  if (groqSpentMs >= GROQ_RUN_BUDGET_MS) throw Object.assign(new Error(`Groq time budget for this run exhausted (${Math.round(groqSpentMs / 1000)}s)`), { budget: true });
  const groqCallStart = Date.now();
  try {
    return await groqInner(prompt, { json, temperature, reasoning });
  } finally {
    groqSpentMs += Date.now() - groqCallStart;
  }
}
async function groqInner(prompt, { json = true, temperature = 0.8, reasoning = "low" } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "aw-groq-"));
  const hdr = join(tmp, "h"), req = join(tmp, "req.json"), respH = join(tmp, "rh"), respB = join(tmp, "rb");
  writeFileSync(hdr, `Authorization: Bearer ${GROQ_KEY}\nContent-Type: application/json\nUser-Agent: ${UA}\n`, { mode: 0o600 });
  const system = json
    ? "You are a careful article writer. Return only valid JSON that matches the requested schema. No markdown fences and no commentary. When a body field is requested, write a long, complete article of 1,900-2,300 words in that field (hard limits 1,750-2,510; short drafts are rejected and retried). Always include faq (4-6 items), story (exactly 7 cards) and storyMetaTitle (own short, catchy Web Story title, 25-45 chars, different from the article title) as top-level JSON keys, never only as body sections."
    : "You are a careful article writer. Follow the instructions exactly.";
  let lastErr = "";
  try {
    for (const model of GROQ_MODELS) {
      let useJsonFormat = json;
      const payload = {
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
        temperature,
        // qwen/qwen3.8-27b caps completions at 16384; gpt-oss allows 32768.
        max_tokens: /qwen/i.test(model) ? 16384 : 32768,
      };
      if (/gpt-oss/i.test(model)) {
        payload.reasoning_effort = reasoning;
        payload.include_reasoning = false;
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        if (GROQ_DEAD) throw killGroq(GROQ_DEAD);
        assertBudget(`groq ${model}`);
        await groqCooldown();
        if (budgetMessage()) throw Object.assign(new Error(`groq ${model}: ${budgetMessage()}`), { budget: true });
        if (useJsonFormat) payload.response_format = { type: "json_object" };
        else delete payload.response_format;
        writeFileSync(req, JSON.stringify(payload));
        let code = 0, raw = "", headerText = "";
        try {
          const printed = execFileSync("curl", ["-sS", "-m", "180", "-H", `@${hdr}`, "--data-binary", `@${req}`,
            "-D", respH, "-o", respB, "-w", "%{http_code}",
            "https://api.groq.com/openai/v1/chat/completions"], { encoding: "utf8", maxBuffer: 64 << 20 });
          code = Number(printed.trim());
          raw = existsSync(respB) ? readFileSync(respB, "utf8") : "";
          headerText = existsSync(respH) ? readFileSync(respH, "utf8") : "";
        } catch (e) { lastErr = `${model} curl failed (${String(e.message).split("\n")[0].slice(0, 120)})`; log(lastErr); continue; }
        let data = {};
        try { data = JSON.parse(raw); } catch {}
        if (code !== 200) {
          const errMsg = String(data?.error?.message || "").replace(/\s+/g, " ").slice(0, 400);
          lastErr = `${model} HTTP ${code} ${data?.error?.code || data?.error?.type || ""} ${errMsg}`.trim();
          log(lastErr);
          if (code === 400 && /json_validate_failed/i.test(raw) && useJsonFormat) {
            useJsonFormat = false;
            log(`${model} json_validate_failed; retrying without strict JSON mode`);
            continue;
          }
          if ([400, 401, 403, 404].includes(code)) break;
          // Daily caps (TPD/RPD) will not reset in this run; skip this model and try the next.
          if (code === 429 && /tokens per day|\bTPD\b|requests per day|\bRPD\b/i.test(`${errMsg} ${raw}`)) {
            log(`${model} daily quota exhausted; skipping to the next Groq model`);
            break;
          }
          // 413 on Groq's free tier: if a single request itself exceeds the model's TPM cap, waiting cannot help — skip to the next model.
          if (code === 413) {
            const capMatch = `${errMsg} ${raw}`.match(/Limit\s+(\d+),\s*Requested\s+(\d+)/i);
            if (capMatch && Number(capMatch[2]) > Number(capMatch[1])) {
              log(`${model} request (${capMatch[2]} tokens) exceeds model TPM limit (${capMatch[1]}); skipping to next Groq model`);
              break;
            }
          }
          if (code === 413 && /tokens per minute|\bTPM\b|rate_limit/i.test(`${errMsg} ${raw}`)) {
            groqLastTokens = Math.max(groqLastTokens, GROQ_TPM);
            groqLastAt = Date.now() - 1000;
            GROQ_OVERLOAD_HITS++;
            const wait = Math.max(groqRetryMs(headerText, errMsg, attempt), 65_000);
            groqRateWaitMs += wait;
            if (GROQ_OVERLOAD_HITS >= 4 || groqRateWaitMs >= GROQ_RATE_BUDGET_MS) {
              throw killGroq(`${lastErr} (rate-limit budget exhausted)`);
            }
            log(`waiting ${Math.round(wait / 1000)}s after Groq TPM 413 (budget ${Math.round(groqRateWaitMs / 1000)}s/${Math.round(GROQ_RATE_BUDGET_MS / 1000)}s)`);
            await sleep(wait);
            continue;
          }
          if (code === 503 || code === 429 || code === 500) {
            GROQ_OVERLOAD_HITS++;
            const wait = groqRetryMs(headerText, errMsg, attempt);
            groqRateWaitMs += wait;
            if (GROQ_OVERLOAD_HITS >= 4 || groqRateWaitMs >= GROQ_RATE_BUDGET_MS) {
              throw killGroq(`${lastErr} (rate-limit budget exhausted)`);
            }
            log(`waiting ${Math.round(wait / 1000)}s for Groq rate limit (budget ${Math.round(groqRateWaitMs / 1000)}s/${Math.round(GROQ_RATE_BUDGET_MS / 1000)}s)`);
            await sleep(wait);
            continue;
          }
          await sleep(5000);
          continue;
        }
        const msg = data.choices?.[0]?.message || {};
        const text = String(msg.content || "").trim();
        if (!text) { lastErr = `${model} empty response (${data.choices?.[0]?.finish_reason || "?"})`; log(lastErr); continue; }
        if (json && text.length < 400) { lastErr = `${model} response too short (${text.length} chars)`; log(lastErr); continue; }
        rememberGroqUsage(data, text.length);
        log(`groq model ${model} answered (${text.length} chars, ${groqLastTokens} tokens)`);
        if (!json) return { provider: "groq", model, out: text };
        const parsed = parseModelJson(text);
        if (parsed !== undefined) return { provider: "groq", model, out: parsed };
        lastErr = `${model} returned invalid JSON`; log(lastErr);
      }
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  throw new Error(`All Groq models failed: ${lastErr}`);
}

async function complete(prompt, { json = true, temperature = 0.8, models, parts = [], provider, reasoning } = {}) {
  const order = provider ? [provider] : writerProviders();
  if (!order.length) throw new Error("No article writer available (need GEMINI_API_KEY or GROQ_API_KEY)");
  let lastErr;
  for (const p of order) {
    if (p === "gemini") {
      if (!KEY) { lastErr = new Error("GEMINI_API_KEY is missing"); continue; }
      try {
        return await gemini(prompt, { json, temperature, models: models || MODELS, parts });
      } catch (e) {
        lastErr = e;
        if (canUseGroq() && !parts.length && (!geminiUsable() || e.geminiUnavailable || e.cooldown)) {
          log(`Gemini unavailable for this attempt (${e.message}); falling back to Groq`);
          try {
            return await groq(prompt, { json, temperature, reasoning });
          } catch (ge) {
            throw ge;
          }
        }
        throw e;
      }
    }
    if (p === "groq") {
      if (parts.length) { lastErr = new Error("Groq fallback does not support image inputs"); continue; }
      if (!GROQ_KEY) { lastErr = new Error("GROQ_API_KEY is missing"); continue; }
      try {
        return await groq(prompt, { json, temperature, reasoning });
      } catch (e) {
        lastErr = e;
      }
    }
  }
  throw lastErr || new Error("No LLM provider produced a response");
}

// ---------- link + content checks ----------
async function urlOk(url) {
  let host = "";
  try { host = new URL(url).hostname; } catch { return false; }
  if (AFFIL_HOSTS.some((h) => host.endsWith(h))) return false;
  const trusted = AUTH_HOST.test(host);
  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
  };
  for (const method of ["HEAD", "GET"]) {
    try {
      const r = await fetch(url, { method, redirect: "follow", headers, signal: AbortSignal.timeout(20000) });
      if (r.status >= 200 && r.status < 300) return true;
      // known .gov/.edu hosts often block datacenter runners with 403/405: the page exists, so accept it
      if (trusted && (r.status === 403 || r.status === 405)) return true;
    } catch { /* try GET next */ }
  }
  return false;
}
const BANNED_HOST = /(^|\.)(amazon\.|amzn\.to|walmart\.|ebay\.|target\.com|bestbuy\.|homedepot\.|lowes\.|wayfair\.|etsy\.|aliexpress\.|costco\.|temu\.|shein\.)/i;
const AUTH_HOST = /\.(gov|edu|mil)$|\.gov\.uk$|\.ac\.uk$/i;
const RISKY = [
  /\bwe (?:tested|tried|used|reviewed)\b/i, /\b(?:our|my) (?:test|tests|testing|team tested)\b/i, /\bin our (?:testing|experience|kitchen|home)\b/i,
  /\bhands-on\b/i, /\b\d(?:\.\d)?\s?(?:out of|\/)\s?(?:5|10)\b/i, /\b\d(?:\.\d)?[- ]stars?\b/i, /\btestimonial/i,
  /\bcustomers (?:say|love|rave|report)\b/i, /\breviewers (?:say|love|rave|report)\b/i, /\bcures?\b/i, /\bclinically\b/i,
  /\bdoctor[- ]recommended\b/i, /\bkills? (?:99|germs|bacteria|viruses)/i, /\bguaranteed results\b/i,
];
function riskyHits(text) {
  const hits = [];
  for (const re of RISKY) {
    const g = new RegExp(re.source, "gi");
    for (const m of text.matchAll(g)) {
      const before = text.slice(Math.max(0, m.index - 30), m.index).toLowerCase();
      if (/\b(not|never|no|n't|haven't|didn't)\b|n't /.test(before)) continue;
      hits.push(m[0]);
    }
  }
  return [...new Set(hits)];
}
const UNTESTED = [
  /\b(?:we|this desk|daily insight desk)\s+(?:have|has|had)\s+not\s+(?:tested|used|run|tried|measured|held|ordered|watched)/i,
  /\bwe\s+(?:did not|didn't|do not|don't)\s+(?:test|use|run|measure|hold|order|watch|try)\b/i,
  /\b(?:have|has|had)(?:n't| not)\s+tested\b/i,
  /\bnot\s+hands-?on\b/i,
  /\bhands-?on\s+tested\b/i,
  /\bnot a test(?:\s+by|\s+we|\s+from|\s+of|\s+this)?\b/i,
  /\bthis desk has not\b/i,
  /\bwe have not (?:stood|confirmed|repeated|been)\b/i,
];
function untestedHits(text) {
  const hits = [];
  for (const re of UNTESTED) {
    const g = new RegExp(re.source, "gi");
    for (const m of text.matchAll(g)) hits.push(m[0]);
  }
  return [...new Set(hits)];
}
// Seller-benefit hedges. Care-instruction conditionals ("if the maker says so") and
// pointers to current price/terms/care on the seller's page are allowed.
const SELLER_HEDGES = [
  /\baccording to the (?:seller|manufacturer|brand|maker|vendor|listing|product page)\b/i,
  /\bper the (?:seller|maker|manufacturer|brand|vendor|listing|product(?: page)?)\b/i,
  /\b(?:is |are |was |were )?marketed as\b/i,
  /\bsold as\b/i,
  /\bon its product page\b/i,
  /\bthe (?:seller|manufacturer|brand|maker|vendor) (?:says|claims|states|lists|notes|reports|describes|presents|calls)\b/i,
];
function sellerHedgeHits(text) {
  const hits = [];
  for (const re of SELLER_HEDGES) {
    const g = new RegExp(re.source, "gi");
    for (const m of text.matchAll(g)) {
      const before = text.slice(Math.max(0, m.index - 48), m.index).toLowerCase();
      const around = text.slice(Math.max(0, m.index - 48), Math.min(text.length, m.index + m[0].length + 48)).toLowerCase();
      if (/\b(if|unless|when|whether)\b/.test(before)) continue;
      if (/\b(says so|says otherwise|not to soak|stay out|care instructions|care steps|placement guidance|maker allows)\b/.test(around)) continue;
      hits.push(m[0]);
    }
  }
  return [...new Set(hits)];
}
function sameOffer(a, b) {
  try {
    const ua = new URL(a);
    const ub = new URL(b);
    const norm = (u) => `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}${u.search}`;
    return norm(ua) === norm(ub);
  } catch {
    return false;
  }
}
const words = (md) => md.replace(/\{%[\s\S]*?%\}/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*_>`|-]/g, " ").split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;
const mdLinks = (md) => [...md.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)].map((m) => ({ full: m[0], text: m[1], href: m[2], index: m.index }));


// Mechanical fixes done in code so we never spend a Gemini call re-prompting for them.
function sanitizeProsCons(body) {
  if (!body || typeof body !== "string") return body;
  // Remove H2 sections whose title is pros, cons, drawbacks, downsides, limitations, trade-offs (case-insensitive)
  // but keep "good to know", "best results when", "where ... fits", "who it's ideal for", etc.
  const regex = /\n##\s+(?:pros\s+and\s+cons|pros\/cons|pros|cons|drawbacks|downsides|limitations|trade[- ]offs)\b[\s\S]*?(?=\n##\s+|\s*$)/gi;
  let cleaned = body.replace(regex, "");
  return cleaned;
}

function autoFix(a, ctx) {
  if (!a || typeof a.body !== "string") return a;
  a.body = sanitizeProsCons(a.body);
  a.body = a.body.replace(/,?\s*\b(?:according to the (?:seller|manufacturer|brand)|per the (?:seller|manufacturer|product page))\b,?/gi, "");
  const stripped = a.body.replace(/\n## (?:Sources|FAQ|Frequently asked questions)\b[\s\S]*?(?=\n## |$)/gi, "\n");
  if (stripped !== a.body) {
    a.body = stripped.trim() + "\n";
    log("auto-removed Sources/FAQ section from body");
  }
  const known = new Set(ctx.existing.map((g) => g.url));
  const seen = new Set();
  let internalCount = 0;
  // drop internal links that are not existing article URLs, duplicates, and extras beyond 6
  a.body = a.body.replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, (m, t, href) => {
    const target = href.split("#")[0];
    if (!known.has(target) || seen.has(target) || internalCount >= 6) return t;
    seen.add(target); internalCount++;
    return m;
  });
  // drop in-page jumps to headings that will not exist (H2/H3 plus layout ids)
  const headingIds = new Set(["sources", "faq-title", "faq", "main", "cluster-title", "related-title", "recommend-title"]);
  for (const hm of a.body.matchAll(/^#{2,3}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm)) headingIds.add(slugify(hm[1].trim()));
  a.body = a.body.replace(/\[([^\]]+)\]\(#([^)]+)\)/g, (m, text, id) => {
    const slug = slugify(id);
    if (headingIds.has(id) || headingIds.has(slug)) return m;
    log(`auto-removed broken in-page link #${id}`);
    return text;
  });
  // insert one in-sentence affiliate CTA when missing
  const product = ctx.product ? PRODUCTS[ctx.product] : null;
  if (product && product.href) {
    const has = mdLinks(a.body).some((l) => sameOffer(l.href, product.href));
    if (!has) {
      const short = a.body.search(/\{%\s*product\s+"[a-z0-9]+"\s*%\}/);
      const limit = short === -1 ? a.body.length : short;
      const paras = [...a.body.slice(0, limit).matchAll(/(^|\n\n)([^\n#{|>*-][^\n]*[.!?])(?=\n\n|\s*$)/g)];
      const pick = paras.reverse().find((m) => !/^\d+\./.test(m[2]) && !/\]\(https?:/.test(m[2]));
      if (pick) {
        const name = product.name || "this product";
        const sentence = ` If this sounds like what you need, [take a look at what ${name} offers](${product.href}).`;
        const start = pick.index + pick[1].length;
        a.body = a.body.slice(0, start) + pick[2] + sentence + a.body.slice(start + pick[2].length);
        log("auto-inserted affiliate CTA");
      }
    }
    const n = (a.body.match(new RegExp(`\\{%\\s*product\\s+"${ctx.product}"\\s*%\\}`, "g")) || []).length;
    if (n === 0) {
      a.body = a.body.replace(/\s*$/, `\n\n{% product "${ctx.product}" %}\n`);
      log("auto-inserted product shortcode");
    }
  }
  for (const k of ["title", "metaTitle"]) {
    if (typeof a[k] !== "string" || !a[k].trim()) continue;
    const fixed = grammarTitle(a[k]);
    if (fixed !== a[k].trim() && (k === "title" || fixed.length <= 65)) {
      log(`grammar-fixed ${k}: "${a[k]}" -> "${fixed}"`);
      a[k] = fixed;
    }
  }
  // Ensure storyMetaTitle is always shorter, catchier, and distinct from the article title
  if (a.title) {
    const rawStoryTitle = String(a.storyMetaTitle || "").replace(/\s+/g, " ").trim().replace(/…+$/, "").trim();
    const articleLen = String(a.title || "").trim().length;
    const maxLen = Math.min(48, articleLen > 17 ? articleLen - 5 : 48);
    const badStoryTitle = !rawStoryTitle
      || rawStoryTitle.length < 12
      || rawStoryTitle.length > maxLen
      || titleSimilarity(rawStoryTitle, a.title) >= 0.6
      || (a.metaTitle && titleSimilarity(rawStoryTitle, a.metaTitle) >= 0.6);
    if (badStoryTitle) {
      const fixedAngle = storyAngle({
        slug: a.slug || slugify(a.title),
        articleTitle: a.title,
        articleMetaTitle: a.metaTitle,
        coverTitle: Array.isArray(a.story) ? a.story[0]?.title : undefined,
        cards: Array.isArray(a.story) ? a.story : [],
        proposed: { title: rawStoryTitle, description: a.storyMetaDescription },
      });
      log(`auto-adjusted storyMetaTitle: "${rawStoryTitle}" -> "${fixedAngle.metaTitle}"`);
      a.storyMetaTitle = fixedAngle.metaTitle;
      if (!a.storyMetaDescription || String(a.storyMetaDescription).length < 70 || String(a.storyMetaDescription).length > 158) {
        a.storyMetaDescription = fixedAngle.metaDescription;
      }
    }
  }
  return a;
}

// ---------- topic clusters (pillar + supporting articles) ----------
const CLUSTER_TABLE_INTENTS = new Set(["best", "vs", "pros-cons", "overview", "worth-it"]);
function clusterMates(item, existing) {
  if (!item.cluster) return { pillar: null, siblings: [] };
  const same = existing.filter((g) => g.data.cluster === item.cluster && g.data.permalink !== undefined);
  return { pillar: same.find((g) => g.data.clusterRole === "pillar") || null, siblings: same.filter((g) => g.data.clusterRole !== "pillar") };
}

function checkArticle(a, ctx) {
  const errs = [];
  for (const k of ["title", "metaTitle", "description", "dek", "slug", "body", "faq", "story", "sources", "related", "heroQuery", "heroAlt"]) if (!a[k]) errs.push(`missing field ${k}`);
  if (errs.length) return errs;
  const body = a.body;
  const wc = words(body);
  if (wc < MIN_WORDS) errs.push(`body has ${wc} words; it must be ${MIN_WORDS}-${MAX_WORDS} words (aim 1,900-2,300): expand it with substance — add or deepen H2 sections with practical steps, examples, a comparison table or lists — without filler or repetition`);
  if (wc > MAX_WORDS) errs.push(`body has ${wc} words; it must be ${MIN_WORDS}-${MAX_WORDS} words (aim 1,900-2,300): trim it down, keeping the short answer, the required sections and the Bottom line`);
  const storyTitle = String(a.storyMetaTitle || "").replace(/\s+/g, " ").trim().replace(/…+$/, "").trim();
  if (storyTitle.length < 12 || storyTitle.length > 48) errs.push(`storyMetaTitle must be 12-48 chars (aim 25-45; got ${storyTitle.length}): a short, catchy English Web Story title (storyTitle), different from the article title`);
  else if (storyTitle.length > String(a.title || "").trim().length - 5) errs.push(`storyMetaTitle must be clearly shorter than the article title (${String(a.title).trim().length} chars): use at most ${String(a.title).trim().length - 5} chars`);
  else if (titleSimilarity(storyTitle, a.title) >= 0.6 || titleSimilarity(storyTitle, a.metaTitle) >= 0.6) errs.push("storyMetaTitle is too similar to the article title/metaTitle: write a shorter, catchier Web Story title (storyTitle) with a different angle");
  if (/^# /m.test(body)) errs.push("body must not contain an H1 (# ). Start sections with ## ");
  if ((body.match(/^## /gm) || []).length < 5) errs.push("body needs at least 5 H2 sections");
  if (!/^### /m.test(body)) errs.push("body needs at least one H3 (###) subsection");
  if (/^## .*pros (?:and )?cons/im.test(body) || /\*\*Pros:?\*\*/.test(body) || /\*\*Cons:?\*\*/.test(body)) {
    errs.push('Do not write a "## Pros and cons" section, "**Pros**" list, or "**Cons**" list. Frame benefits as standalone sections instead.');
  }
  if (!/^## .*who .{0,40}(ideal for|(it|this) is for)/im.test(body)) {
    errs.push('body needs a "## Who it\'s ideal for" section (or similar positive fit wording)');
  }
  if (/^## .*who should skip/im.test(body) || /^###?\s+Who should skip/im.test(body)) {
    errs.push('reframe "who should skip it" as "## Who it\'s ideal for" with a positive fit note');
  }
  if (/^## (sources|faq|frequently asked)/im.test(body)) errs.push("do not write Sources or FAQ sections in body; they come from fields");
  if (!/^## The short answer\n/i.test(body.trimStart())) errs.push('body must open with "## The short answer"');
  else {
    const afterHeading = body.trimStart().replace(/^##[^\n]*\n+/, "");
    const opening = (afterHeading.split(/\n\s*\n/)[0] || "")
      .replace(/\[([^\]]+)\](\([^)]*\))/g, "$1")
      .replace(/[*_`]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const openingWords = opening.split(/\s+/).filter(Boolean).length;
    if (openingWords < 40 || openingWords > 60) {
      errs.push(`opening answer is ${openingWords} words; it must be a 40-60 word direct answer to the title`);
    }
  }
  const h2Matches = body.match(/^## .+$/gm);
  if (!h2Matches) errs.push('body must contain at least one H2 section');
  else {
    const lastH2 = h2Matches[h2Matches.length - 1].trim();
    if (lastH2 !== '## Bottom line') errs.push('body must end with a "## Bottom line" section (2-3 sentences verdict/takeaway; no new numbers/prices/ratings, no brand claims, no "tested")');
    else {
      const idx = body.indexOf("\n## Bottom line");
      if (idx >= 0) {
        const after = body.substring(idx + "\n## Bottom line".length);
        const content = after.replace(/\n*$/, "").trim();
        const wc = words(content);
        if (wc < 25 || wc > 80) errs.push(`"## Bottom line" has ${wc} words; it must be roughly 25-80 words`);
      } else {
        const idx2 = body.indexOf("## Bottom line");
        if (idx2 >= 0) {
          const after = body.substring(idx2 + "## Bottom line".length);
          const content = after.replace(/\n*$/, "").trim();
          const wc = words(content);
          if (wc < 25 || wc > 80) errs.push(`"## Bottom line" has ${wc} words; it must be roughly 25-80 words`);
        }
      }
    }
  }
  if (ctx.product) {
    const n = (body.match(new RegExp(`\\{%\\s*product\\s+"${ctx.product}"\\s*%\\}`, "g")) || []).length;
    if (n !== 1) errs.push(`body must contain the line {% product "${ctx.product}" %} exactly once`);
    const short = body.search(/\{%\s*product\s+"[a-z0-9]+"\s*%\}/);
    if (short !== -1) {
      const start = body.lastIndexOf("\n## ", short);
      const slice = body.slice(start === -1 ? 0 : start, short);
      const cons = slice.match(/\b(trade-?offs?|drawbacks?|limitations?|not a replacement|it is not for|who should skip|does not add a pump|not a pressure washer|treat it as a second surface|hard on (?:a |the )?knife)\b/i);
      if (cons) errs.push(`sales section must be benefits-only (remove "${cons[0]}" from the paragraphs above the product box)`);
    }
  } else if (/\{%\s*product/.test(body)) errs.push("this article has no product; remove the product shortcode");
  const bodyWithoutAllowedTags = body.replace(/\{%\s*(?:product\s+"[a-z0-9]+"|affiliateBanner\s+"[a-z0-9]+"\s*,\s*"[a-z0-9-]+")\s*%\}/g, "");
  if (/\{%/.test(bodyWithoutAllowedTags)) errs.push("no Nunjucks tags other than the product shortcode and affiliate banners");
  const internal = mdLinks(body).filter((l) => l.href.startsWith("/"));
  const known = new Set(ctx.existing.map((g) => g.url));
  const targets = internal.map((l) => l.href.split("#")[0]);
  for (const t of targets) if (!known.has(t)) errs.push(`internal link ${t} is not an existing article URL`);
  if (new Set(targets).size !== targets.length) errs.push("each internal target may be linked only once in body");
  if (new Set(targets).size < Math.min(3, known.size)) errs.push(`only ${new Set(targets).size} in-sentence internal links; need 3-6 different articles`);
  if (new Set(targets).size > 6) errs.push("more than 6 internal links");
  for (const l of internal) {
    const line = body.slice(body.lastIndexOf("\n", l.index) + 1, body.indexOf("\n", l.index) === -1 ? undefined : body.indexOf("\n", l.index));
    if (/^#/.test(line)) errs.push(`internal link inside a heading: ${l.full}`);
    if (/^(click here|here|this|read more|this guide)$/i.test(l.text.trim())) errs.push(`weak anchor text "${l.text}"`);
  }
  if (ctx.item?.cluster) {
    const mates = clusterMates(ctx.item, ctx.existing);
    if (mates.pillar && !targets.includes(mates.pillar.url)) errs.push(`link once, inside a sentence, to the cluster pillar article ${mates.pillar.url} ("${mates.pillar.data.title}")`);
    if (mates.siblings.length >= 2 && !mates.siblings.some((g) => targets.includes(g.url))) errs.push("link to at least one sibling article from the same topic cluster (see the cluster list)");
    if (CLUSTER_TABLE_INTENTS.has(ctx.item.intent) || ctx.item.role === "pillar") {
      if (!/^\|.+\|[ \t]*\n\|[ \t:|-]+\|[ \t]*$/m.test(body)) errs.push("body needs one Markdown comparison table (header row, separator row, 3-5 rows) as specified in the prompt");
    }
  }
  const productHref = ctx.product && PRODUCTS[ctx.product] ? PRODUCTS[ctx.product].href : "";
  for (const l of mdLinks(body).filter((x) => /^https?:/i.test(x.href))) {
    let host = ""; try { host = new URL(l.href).hostname.replace(/^www\./, ""); } catch {}
    if (BANNED_HOST.test(host)) errs.push(`forbidden external link ${host}`);
    else if (AFFIL_HOSTS.includes(host) && !sameOffer(l.href, productHref)) errs.push(`forbidden external link ${host}`);
  }
  if (ctx.product && productHref) {
    const ctas = mdLinks(body).filter((l) => sameOffer(l.href, productHref));
    if (!ctas.length) errs.push("body needs at least one in-sentence call to action linking to the product's affiliate URL");
    for (const l of ctas) {
      if (/^(click here|here|this|read more|this guide|buy now)$/i.test(l.text.trim())) errs.push(`weak affiliate anchor text "${l.text}"`);
    }
  }
  const hay = [body, ...a.faq.map((f) => `${f.q} ${f.a}`), a.description, a.dek, ...(Array.isArray(a.story) ? a.story.map((s) => `${s.title || ""} ${s.text || ""}`) : [])].join("\n");
  const hits = riskyHits(hay);
  if (hits.length) errs.push(`remove these claims (no tests, ratings, testimonials or medical claims): ${hits.join("; ")}`);
  const untested = untestedHits(hay);
  if (untested.length) errs.push(`do not say or imply we did not test or use the product (remove: ${untested.join("; ")})`);
  const hedges = sellerHedgeHits(hay);
  if (hedges.length) errs.push(`state product benefits confidently as what the product is designed to do; do not hedge with seller-attribution phrases (remove: ${hedges.join("; ")})`);
  if (!Array.isArray(a.story) || a.story.length !== 7) errs.push("story must have exactly 7 cards");
  if (a.faq.length < 4) errs.push("faq needs 4-6 items");
  if (a.metaTitle.length > 65) errs.push("metaTitle must be at most 60 characters");
  if (a.description.length < 110 || a.description.length > 170) errs.push("description must be 140-160 characters");
  if (!/^[a-z0-9-]{8,80}$/.test(a.slug)) errs.push("slug must be lowercase-hyphenated");
  if (ctx.existing.some((g) => g.url.endsWith(`/${a.slug}/`))) errs.push("slug already exists");
  return errs;
}

// ---------- prompt ----------
const INTENT_FORMAT = {
  best: "BEST-OF GUIDE: open with the pick for the reader's situation; then the comparison table; then 'what to look for' criteria; then who each option suits.",
  vs: "HEAD-TO-HEAD: open with a clear verdict by situation (when to choose A, when to choose B); then the comparison table; then 3-4 situations with a pick each.",
  "worth-it": "BUYING DECISION: open with a yes/no/it-depends verdict and the one condition that decides it; then the comparison table or a short fit checklist; then the cases where it pays off.",
  "pros-cons": "BALANCED GUIDE: open with the one-sentence balance; then the comparison table; then benefits and practical tips in detail.",
  overview: "PRODUCT OVERVIEW (not a review): describe what it is and what it is designed to do using only the PRODUCT block; never claim testing or ratings; include the comparison table against the usual alternatives.",
  fit: "FIT GUIDE: open with whether it suits this exact situation and why; then a short table of situations; then how to get the best results there.",
  "how-to": "HOW-TO: open with the shortest correct answer; then numbered steps; then mistakes to avoid. A small table is optional.",
};
function clusterBlock(item, existing) {
  if (!item.cluster) return "";
  const { pillar, siblings } = clusterMates(item, existing);
  const lines = [`TOPIC CLUSTER: "${item.cluster}". This article is the ${item.role === "pillar" ? "PILLAR (the main hub for this topic)" : "supporting article"}. QUERY INTENT: ${item.intent || "informational"}.`];
  if (INTENT_FORMAT[item.intent]) lines.push(`FORMAT: ${INTENT_FORMAT[item.intent]}`);
  if (item.role === "pillar") {
    lines.push("As the pillar, cover the whole topic broadly and link to 3 of the supporting articles below when any exist, then to other relevant existing articles to reach 3-6 links.");
  } else if (pillar) {
    lines.push(`PILLAR YOU MUST LINK (once, in a sentence in the first half of the body, descriptive anchor): ${pillar.url} | ${pillar.data.title}`);
  }
  if (siblings.length) lines.push(`SIBLING ARTICLES IN THIS CLUSTER (link to ${item.role === "pillar" ? "3" : "2-3"} that are most relevant, inside normal sentences):\n${siblings.map((g) => `- ${g.url} | ${g.data.title}`).join("\n")}`);
  lines.push("All cluster links count toward the 3-6 internal links limit.");
  return lines.join("\n");
}

function selectRelevantGuides(item, existing, limit = 30) {
  if (existing.length <= limit) return existing;
  const queryText = `${item.topic || ""} ${item.keyword || ""} ${item.cluster || ""} ${item.silo || ""}`.toLowerCase();
  const qTokens = new Set(queryText.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2));
  const scored = existing.map((g) => {
    let score = 0;
    if (item.cluster && g.data.cluster === item.cluster) score += 100;
    if (item.silo && g.data.silo === item.silo) score += 20;
    const text = `${g.url} ${g.data.title || ""}`.toLowerCase();
    for (const t of qTokens) if (text.includes(t)) score += 5;
    return { g, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.g);
}

function buildPrompt(item, existing, feedback) {
  const product = item.product ? PRODUCTS[item.product] : null;
  const promptGuides = selectRelevantGuides(item, existing, 30);
  const list = promptGuides.map((g) => `- ${g.url} | ${g.data.title}`).join("\n");
  const productBlock = product ? `
PRODUCT FOR THIS ARTICLE (the only facts you may state about it; do NOT invent a price, spec, size, rating, or review):
key: ${item.product}
name: ${product.name}
affiliate URL (use this exact URL for in-text calls to action): ${product.href}
facts: ${product.summary} ${product.points.join(" ")}
${product.rules ? `Offer rules: ${product.rules}` : ""}
${product.geo ? `Geo: this offer is for ${product.geo} only. Do not promise shipping or availability outside ${product.geo}.` : ""}
State these facts confidently as what the product is designed to do or does. Do not hedge them with "according to the seller," "per the seller," "the manufacturer says," "the brand claims," "per the product page," "the seller presents," or "is marketed as."
Write a short section near the end titled "Where ${product.name} fits" (or similar). In that section, and in every paragraph that sells the product, mention ONLY benefits and persuade the reader to look at the offer. Never mention cons, trade-offs, drawbacks, limitations, or what the product is not. Do not undercut the product there (no "but it won't...", no "treat it as a second surface", no "not a replacement for..."). Elsewhere in the article, keep the how-to honest. **Do not write a "## Pros and cons" section, do not write a "Cons" list, and do not frame "Good to know" or "Best results when" as drawback lists. Frame the audience section as "## Who it's ideal for" with a short positive fit note only.** Place this exact line on its own line, once, at the end of that benefits-only sales section: {% product "${item.product}" %}
Do not add affiliateBanner shortcodes; the writer inserts three product banners automatically.
The product box already includes a button to the same offer. Still include in-sentence Markdown links to the affiliate URL: [natural, specific anchor](${product.href}). Write at least two of these CTAs in benefit-focused sentences, where a reader who is ready to look at the offer would naturally want them. Never use "click here", "buy now", or "this guide" as the anchor. Do not place a CTA immediately after a list of drawbacks.
Do not write an affiliate disclosure, a commission notice, or a "we may earn" line; the site inserts a short note automatically before the first offer link.` : `
This is a helpful guide with no product box. Do not include any product shortcode or affiliate URL.`;
  return `You write for Daily Insight Desk (dailyinsightdesk.com), a US home & garden guide site. US English, US units.

Every article must balance three goals. The piece should read as a useful guide first, not as an ad:
1) ATTRACT TRAFFIC (SEO). Write for this target long-tail search and the real intent behind it: "${item.keyword}". Put the target keyword, or a very close natural variant, in the title (the title becomes the on-page H1). The title must be grammatical English with the articles a/an/the where English needs them (write "Is a portable heater for a bedroom worth it?", never "Is portable heater for bedroom worth it?"; write "plug-in", not "plug in", when it modifies a noun); the working topic "${item.topic}" may be a raw keyword, so fix its grammar rather than copying it, in the 40-60 word opening answer, and in exactly one H2. Use descriptive, specific H2/H3s a searcher would scan. The first paragraph must be a direct 40-60 word answer to the title question, so a search or AI system can quote it. The FAQ field should cover related questions people actually search.
2) ADD REAL VALUE. The guide must stand on its own as practical how-to help even if the reader never clicks a product link. Give clear steps, constructive "good to know" tips, and advice they can use today. Be specific, never filler.
3) SELL, WITHOUT READING AS AN AD. When a product is provided, give it a benefits-only sales section: concrete benefits, a next step, and in-sentence calls to action to the affiliate URL. In that section, and in any paraphrase of the product box, never mention cons, trade-offs, or drawbacks. Do not write a sales letter, and do not treat the product as the only possible answer in the rest of the guide.

Voice: plain, specific, confident, a little dry; short declarative sentences; practical steps; in the product sales section, only benefits. Persuasive because it is useful, never bland filler, never hype.

ARTICLE TOPIC: ${item.topic}
TARGET LONG-TAIL SEARCH: "${item.keyword}"
SILO: ${item.silo}
TODAY: ${TODAY}
${clusterBlock(item, existing)}
${productBlock}

HARD RULES
0. ${BLOCK_RULE}
1. Body: 1,750-2,510 words of Markdown, aiming for 1,900-2,300 (a body under 1,750 words is rejected and you will be asked to expand it). To reach that length with substance, structure it as: the short-answer opening below, then 6-8 H2 sections of roughly 220-320 words each (practical steps, examples, criteria, a comparison table or lists where they help; the Who it's ideal for and product sections count among them), and the Bottom line at the end. No filler and no repeating the same point in different words to inflate the count. The FAQ (4-6 questions) is a separate JSON field, not part of the body count. Use ## for sections and ### for subsections. No H1. Open with "## The short answer", then immediately a single 40-60 word paragraph that directly answers the title question in plain English and, for a best/vs/worth-it question, states the clear recommendation or verdict (the right type of option for the reader's situation, or the featured product when it matches the query) in that same paragraph. No preamble, no "in this guide", no throat-clearing. Then continue the article. Do NOT write a "## Pros and cons" section, do not write a "Cons" list, and do not frame "Good to know" or "Best results when" as drawback lists. Do not write a "who should skip it" or "it is not for" block. Do NOT write a Sources or FAQ section in the body. End the body with a "## Bottom line" section (2-3 direct sentences giving the verdict/takeaway; no new numbers/prices/ratings, no brand claims, no "tested"). This must be the last section in the body; Sources and FAQ are separate JSON fields.
2. Never claim we tested, tried, used, measured, or reviewed anything. Also never state or imply that we did not test or use a product. Do not write phrases such as "we haven't tested", "we have not used", "we did not use", "not hands-on", "this desk has not tested", or "not a test by Daily Insight Desk." No testimonials, quotes from customers, review counts, star ratings, or invented statistics. No medical or health claims. No prices or specs unless given above. Attribute official publications (.gov, .edu, or a care/manual page) clearly. For the featured product, state the given benefits confidently as what the product is designed to do or does (for example, "RepelNest pouches are a poison-free deterrent you place without bait," not "according to the seller, RepelNest..."). Never write hedging phrases such as "according to the seller," "the manufacturer says," "the brand claims," "per the product page," "per the seller," "per the maker," "the seller says," "the seller presents," or "is marketed as." You may still point readers to the current offer, price, or care instructions on the seller's page.
2b. PRODUCT SALES SECTION: when a product is provided, the "Where X fits" section (or equivalent) and any paragraph that sells the product must be benefits-only and should persuade the reader to look at the offer. Write those benefits as facts about what the product is designed to do, not as attributed claims. Never mention cons, trade-offs, drawbacks, or what the product cannot do in that section.
2c. PROS AND AUDIENCE: do not undercut the product in any section. Lead with strong benefits. Turn any limitations into gentle, constructive "good to know" / "best results when" tips (usage, care, or fit). Frame the audience as "who it's ideal for," not "who should skip it." Stay honest: no false claims, no medical claims, no fake testimonials, and never say or imply that we did not test or use the product.
3. INTERNAL LINKS: put 3-6 links to DIFFERENT existing articles from the list below INSIDE normal sentences, as Markdown links [descriptive anchor](/path/). Anchors are 2-6 natural words describing the target topic (vary them; never "click here"/"this guide"). Each target at most once. Never inside headings. Only use URLs from this list:
${list}
4. EXTERNAL SOURCES: cite 2-3 real, neutral authority pages (US .gov, .edu extension services, or an official manufacturer care/manual page) that you are confident exist at that exact URL; link each once inside a sentence in the body and list it in "sources". Also add 2 extra backup candidates at the end of "sources" with "inline": false (prefer stable top-level pages like epa.gov, cdc.gov, usda.gov, extension.umn.edu, extension.psu.edu that are certain to exist). Mark the linked ones "inline": true. Never link to stores, Amazon, marketplaces, or blogs/roundups with affiliate links.
4b. COMPARISON TABLE (required when FORMAT below says so, welcome elsewhere): right after "The short answer" add ONE Markdown table with a header row, a separator row, and 3-5 data rows, 3-4 columns, for example Option | How it works | Best for | Good to know. Rows are the options or situations the query compares. For the featured product use ONLY facts from the PRODUCT block above. For other options use general, qualitative traits that are common knowledge for that type of product. Never put prices, ratings, dimensions, wattage, BTU, PSI or other numbers in the table unless they appear in the PRODUCT block, never name other brands or products, and never write "tested". Keep cell text short. Do not put links in table cells.
4c. WHO IT'S FOR AND CALLS TO ACTION: in "## Who it's ideal for" use short bullets by situation ("If you ...: ..."). When a product is provided, put one natural affiliate CTA link in the paragraph right after the table (or the short answer, if there is no table), one in the "Who it's ideal for" section, and one in the benefits-only sales section; each anchor describes the benefit or the next step in 4-8 specific words (for example "see what's included and the current price"), and never "click here" or "buy now".
5. FAQ: 4-6 real questions people search (phrase them like the People Also Ask box), answers 2-4 sentences, the first sentence answering directly.
5b. STYLE: US spelling (color, not colour). No brand names except the product above. Do not copy the product facts word for word; paraphrase briefly and let the product box carry the details. Only attribute a claim to a source if that page is specifically about it; otherwise state general advice without attribution. Internal links must read naturally: if a target is only loosely related, write a short bridging sentence that gives the reader a real reason to click.
6. Web Story: exactly 7 cards. Card 1 is a cover. The last card invites reading the full guide. Card titles 3-7 words, text max 18 words. For each card give a concrete stock-photo search query (2-4 plain words, a real scene, no brand names, no text) and alt text describing that scene. ${product ? 'Set "kind":"product" on exactly one card about the product itself; other cards "kind":"stock".' : 'All cards "kind":"stock".'} Also give the Web Story its own SEO angle so it does not compete with the article in Google: "storyMetaTitle" is the Web Story's own short, catchy English title (the storyTitle written to the article front matter; aim 25-45 chars, hard limits 12-48 because the page adds " — Web Story"), clearly different in phrasing from "title" and "metaTitle" — a near-copy is rejected and retried — for example "5 Quick Steps: ...", "... at a Glance", "... in Slides", "... Checklist in Slides". No misleading clickbait and no trailing ellipsis. "storyMetaDescription" is a 110-155 char meta description for the Story that presents it as a quick visual story and ends with "Swipe through, then read the full guide." Benefits-only, no invented numbers, no testing claims.
7. "related": choose the 3 most related existing articles (href from the list) with a one-sentence note on why.
8. Mid-article photo: do not put any image, figure, or HTML in the body (the publisher inserts one photo later). Set "midImageSection" to the exact H2 text of a practical how-to section near the middle (not "The short answer", not pros/cons, not "who it's ideal for" or "who it is for"). Set "midImageQuery" to a 2-4 word stock-photo search for a real scene that illustrates that section (no brand names, no text in the scene). Set "midImageAlt" to one descriptive sentence for that photo that naturally includes the target keyword.

Return ONLY JSON with this shape:
{"title": "question or how-to headline, max 70 chars", "metaTitle": "max 60 chars", "description": "meta description 140-160 chars", "dek": "1-2 sentence standfirst", "slug": "lowercase-hyphen-slug", "readTimeNote": "", "heroQuery": "stock photo search for a wide hero image, 2-4 words", "heroAlt": "alt text for that hero", "midImageSection": "exact H2 text", "midImageQuery": "2-4 word photo search", "midImageAlt": "descriptive alt including the keyword", "body": "markdown", "toc": [{"heading": "exact H2 text", "label": "2-4 word label"}], "faq": [{"q": "", "a": ""}], "sources": [{"name": "Publisher, page title", "url": "https://...", "note": "one sentence on what it supports"}], "related": [{"href": "/path/", "title": "", "note": ""}], "storyMetaTitle": "storyTitle: short, catchy Web Story title, 25-45 chars, different from the article title", "storyMetaDescription": "110-155 chars, quick visual story, ends: Swipe through, then read the full guide.", "story": [{"id": "short-id", "title": "", "text": "", "imageQuery": "", "alt": "", "kind": "stock"}]}
${feedback ? `\nYOUR PREVIOUS DRAFT FAILED THESE CHECKS. Fix every one:\n- ${feedback.join("\n- ")}\n` : ""}`;
}


function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function midFigureHtml({ src, src800, src1600, alt, width, height, caption, captionHtml, product }) {
  const img = src
    ? `<img src="${src}" alt="${esc(alt)}" width="${width}" height="${height}" loading="lazy" decoding="async">`
    : `<img src="${src800}" srcset="${src800} 800w, ${src1600} 1600w" sizes="(min-width: 1040px) 40rem, calc(100vw - 2.5rem)" alt="${esc(alt)}" width="${width}" height="${height}" loading="lazy" decoding="async">`;
  const photo = product
    ? `<a class="product-photo-link affiliate-link" data-product="${esc(product.name)}" href="${esc(product.href)}" rel="sponsored nofollow noopener" target="_blank">${img}</a>`
    : img;
  return `<figure class="frame mid-figure">\n${photo}\n<figcaption>${captionHtml || esc(caption)}</figcaption>\n</figure>`;
}
function insertMidImage(body, figure, headingHint) {
  const headings = [...body.matchAll(/^## .+$/gm)];
  const skip = /the short answer|who (it|this) is for|who it.?s ideal for|pros and cons|good to know|best results|bottom line/i;
  const usable = headings.filter((h) => !skip.test(h[0]));
  const pool = usable.length ? usable : headings.slice(1);
  if (!pool.length) {
    const midAt = Math.max(0, Math.floor(body.length / 2));
    const cut = body.indexOf("\n\n", midAt);
    const at = cut === -1 ? midAt : cut;
    return `${body.slice(0, at)}\n\n${figure}\n${body.slice(at)}`;
  }
  let target;
  const hint = String(headingHint || "").trim().toLowerCase();
  if (hint) target = pool.find((h) => h[0].slice(3).trim().toLowerCase() === hint);
  if (!target) {
    const midAt = Math.floor(body.length / 2);
    target = pool.reduce((best, h) => Math.abs(h.index - midAt) < Math.abs(best.index - midAt) ? h : best);
  }
  let at = target.index + target[0].length;
  const rest = body.slice(at);
  const lead = rest.match(/^\n+(?:\{%[\s\S]*?%\}[ \t]*\n+|[^#\n][^\n]*(?:\n(?!## |### |$)[^\n]*)*\n*)/);
  if (lead) at += lead[0].length;
  return `${body.slice(0, at).replace(/\n*$/, "\n\n")}${figure}\n${body.slice(at).replace(/^\n*/, "")}`;
}
function resolveExistingFile(p) {
  if (!p) return "";
  const file = join(SRC, String(p).replace(/^\//, ""));
  try {
    if (statSync(file).isFile()) return file;
  } catch {}
  return "";
}

function producerMidPath(product) {
  if (!product) return "";
  for (const p of [...(product.storyImages || []), product.image]) {
    const file = resolveExistingFile(p);
    if (file) return file;
  }
  return "";
}

// ---------- images ----------
const usedImages = new Set();
const REGISTRY = join(import.meta.dirname, "hero-registry.json");
const HERO_DHASH_MAX = 8; // 64-bit dHash; this close usually means the same photo
const usedHeroes = []; // { slug, file, sha256, dhash, sourceUrl, sourceId, role }

function srcAsset(p, suffix = "") {
  const rel = String(p || "").replace(/^\//, "");
  if (!rel) return "";
  if (suffix) return join(SRC, `${rel}${suffix}`);
  return join(SRC, rel);
}
function pixabayId(url) {
  const m = String(url || "").match(/-(\d+)\/?(?:[?#].*)?$/);
  return m ? m[1] : "";
}
function sha256Buf(buf) {
  return createHash("sha256").update(buf).digest("hex");
}
async function dhashHex(buf, size = 8) {
  const { data } = await sharp(buf).rotate().grayscale().resize(size + 1, size, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  let bits = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) bits += data[y * (size + 1) + x] < data[y * (size + 1) + x + 1] ? "1" : "0";
  }
  return BigInt(`0b${bits}`).toString(16).padStart((size * size) / 4, "0");
}
function hammingHex(a, b) {
  if (!a || !b) return 64;
  return (BigInt(`0x${a}`) ^ BigInt(`0x${b}`)).toString(2).replace(/0/g, "").length;
}
function rememberSource(url, id) {
  if (url) usedImages.add(url);
  if (id) usedImages.add(`pixabay:${id}`);
}
function heroSharp(buf, w = 1600) {
  return sharp(buf).rotate().resize(w, Math.round((w * 9) / 16), { fit: "cover", position: "attention" }).webp({ quality: 72 });
}
const usedContentSha = new Set();
const usedContentDhash = [];
function rememberContent(sha, dhash) {
  if (sha) usedContentSha.add(sha);
  if (dhash) usedContentDhash.push(dhash);
}
function heroLooksUsed(dhash, sha) {
  if (sha && (usedContentSha.has(sha) || usedHeroes.some((h) => h.sha256 === sha))) return true;
  if (!dhash) return false;
  return usedHeroes.some((h) => hammingHex(h.dhash, dhash) <= HERO_DHASH_MAX)
    || usedContentDhash.some((h) => hammingHex(h, dhash) <= HERO_DHASH_MAX);
}
async function bufferLooksUsed(buf) {
  const variants = [buf];
  // Re-encode with the hero pipeline so a source file is caught when it would
  // produce a hero already on the site (SHA of the raw file often differs).
  try { variants.push(await heroSharp(buf, 1600).toBuffer()); } catch { /* raw-hash checks still apply */ }
  for (const v of variants) {
    const sha = sha256Buf(v);
    if (usedContentSha.has(sha) || usedHeroes.some((h) => h.sha256 === sha)) return true;
    const dhash = await dhashHex(v);
    if (heroLooksUsed(dhash, sha)) return true;
  }
  return false;
}
async function indexPublishedImages() {
  usedContentSha.clear();
  usedContentDhash.length = 0;
  for (const h of usedHeroes) rememberContent(h.sha256, h.dhash);
  const dir = join(SRC, "assets", "images");
  const files = [];
  const walk = (p) => {
    if (!existsSync(p)) return;
    for (const ent of readdirSync(p, { withFileTypes: true })) {
      const fp = join(p, ent.name);
      if (ent.isDirectory()) walk(fp);
      else if (/\.(webp|jpe?g|png)$/i.test(ent.name)) files.push(fp);
    }
  };
  walk(dir);
  for (const fp of files) {
    const rel = (fp.startsWith(`${ROOT}/`) ? fp.slice(ROOT.length + 1) : fp).replaceAll("\\", "/");
    const published = /(^|\/)guide-/.test(rel) || rel.includes("/articles/") || rel.includes("/stories/");
    if (!published) continue;
    const buf = readFileSync(fp);
    const sha = sha256Buf(buf);
    if (usedContentSha.has(sha)) continue;
    usedContentSha.add(sha);
    usedContentDhash.push(await dhashHex(buf));
  }
}
function loadHeroRegistry() {
  // Merge the on-disk registry (source URLs/IDs) with a fresh scan of published heroes.
  let stored = [];
  try {
    if (existsSync(REGISTRY)) stored = JSON.parse(readFileSync(REGISTRY, "utf8")).heroes || [];
  } catch (e) { log(`hero registry read failed: ${e.message}`); }
  const byFile = new Map(stored.map((h) => [h.file, h]));
  usedHeroes.length = 0;
  for (const g of guides()) {
    const hero = g.data?.hero;
    if (!hero) continue;
    const file = srcAsset(hero, "-1600.webp");
    if (!existsSync(file)) continue;
    const buf = readFileSync(file);
    const rel = file.startsWith(`${ROOT}/`) ? file.slice(ROOT.length + 1) : file;
    const prev = byFile.get(rel) || {};
    const slug = g.data.slug || String(g.data.permalink || "").replace(/^\/|\/$/g, "").split("/").pop() || prev.slug || "";
    usedHeroes.push({
      slug,
      file: rel,
      sha256: sha256Buf(buf),
      dhash: "",
      sourceUrl: prev.sourceUrl || "",
      sourceId: prev.sourceId || pixabayId(prev.sourceUrl),
      role: "hero",
    });
    rememberSource(prev.sourceUrl, prev.sourceId || pixabayId(prev.sourceUrl));
  }
  // Keep source URLs for heroes that were replaced (file gone) so we still skip that stock photo.
  for (const h of stored) {
    rememberSource(h.sourceUrl, h.sourceId || pixabayId(h.sourceUrl));
    if (h.role === "hero" && h.file && !usedHeroes.some((x) => x.file === h.file) && h.sourceUrl) {
      /* URL already remembered */
    }
  }
  // Mid-article Pixabay links must not be reused as a later hero either? Mid may reuse? Task: mid must not duplicate a hero. Seed mid source URLs into usedImages too if they appear in bodies.
  for (const g of guides()) {
    for (const m of String(g.raw || "").matchAll(/https:\/\/pixabay\.com\/photos\/[^"'\s)]+/g)) {
      rememberSource(m[0], pixabayId(m[0]));
    }
  }
}
async function fillHeroDhashes() {
  for (const h of usedHeroes) {
    if (h.dhash) continue;
    const abs = h.file.startsWith("/") ? h.file : join(ROOT, h.file);
    if (!existsSync(abs)) continue;
    h.dhash = await dhashHex(readFileSync(abs));
  }
}
function writeHeroRegistry() {
  const payload = {
    _readme: "Hero images already used on the site. The autowriter skips these by source URL/ID and by file or perceptual hash when picking a new hero. Mid-article photos also skip any hero.",
    heroes: usedHeroes.map((h) => ({
      slug: h.slug,
      file: h.file,
      sha256: h.sha256,
      dhash: h.dhash,
      sourceUrl: h.sourceUrl || "",
      sourceId: h.sourceId || "",
      role: h.role || "hero",
    })),
  };
  writeFileSync(REGISTRY, `${JSON.stringify(payload, null, 2)}\n`);
}
async function rememberHero({ slug, file, buf, sourceUrl, sourceId }) {
  const sha = sha256Buf(buf);
  const dhash = await dhashHex(buf);
  const rel = file.startsWith(`${ROOT}/`) ? file.slice(ROOT.length + 1) : file;
  const rec = { slug: slug || "", file: rel, sha256: sha, dhash, sourceUrl: sourceUrl || "", sourceId: sourceId || pixabayId(sourceUrl), role: "hero" };
  const i = usedHeroes.findIndex((h) => h.file === rel || h.slug === rec.slug);
  if (i >= 0) usedHeroes[i] = rec; else usedHeroes.push(rec);
  rememberSource(rec.sourceUrl, rec.sourceId);
  rememberContent(rec.sha256, rec.dhash);
  writeHeroRegistry();
  return rec;
}

let openverseBlocked = false;
const JUNK = /poster|painting|drawing|illustration|engraving|lithograph|map\b|specimen|logo|diagram|coat of arms|flag|film|movie|catalog|catalogue|page \d|book|scan|statue|temple|church|cathedral|saint|god|goddess|shrine|buddha|krishna|shiva|ganesh|idol|deity|religio|bible|cross\b|portrait of|stamp|coin|advert|\bad\b|magazine|newspaper/i;

async function pixabaySearch(query, { orientation = "horizontal", perPage = 10 } = {}) {
  if (!PIXABAY || !query) return [];
  const params = new URLSearchParams({
    key: PIXABAY,
    q: query,
    image_type: "photo",
    orientation,
    safesearch: "true",
    per_page: String(perPage),
  });
  const r = await fetch(`https://pixabay.com/api/?${params}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) { log(`pixabay ${r.status}`); return []; }
  const data = await r.json();
  return Array.isArray(data.hits) ? data.hits : [];
}
function scorePixabayHit(hit, query) {
  const terms = String(query || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const tags = String(hit.tags || "").toLowerCase();
  let score = 0;
  for (const t of terms) if (tags.includes(t)) score += 3;
  if ((hit.imageWidth || 0) >= 1200) score += 1;
  score += Math.log10((hit.downloads || 0) + 1) / 10;
  score += Math.log10((hit.likes || 0) + 1) / 20;
  if (JUNK.test(tags)) score -= 5;
  return score;
}
async function downloadPixabayHit(hit) {
  const url = hit.largeImageURL || hit.webformatURL;
  if (!url) return null;
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  const meta = await sharp(buf).metadata();
  if (!meta.width || Math.min(meta.width, meta.height) < 540) return null;
  return { buf, meta, url, pageURL: hit.pageURL, tags: hit.tags, w: hit.imageWidth, h: hit.imageHeight, credit: "Pixabay" };
}
async function pixabayMidImage(query) {
  try {
    const hits = await pixabaySearch(query, { orientation: "horizontal", perPage: 20 });
    const ranked = hits
      .filter((h) => {
        const url = h.largeImageURL || h.webformatURL;
        const id = String(h.id || pixabayId(h.pageURL));
        return url && !usedImages.has(url) && !usedImages.has(h.pageURL) && !usedImages.has(`pixabay:${id}`);
      })
      .sort((a, b) => scorePixabayHit(b, query) - scorePixabayHit(a, query));
    for (const hit of ranked) {
      const got = await downloadPixabayHit(hit);
      if (!got) continue;
      if (await bufferLooksUsed(got.buf)) { log(`pixabay mid skipped, matches an existing hero: ${hit.pageURL || got.url}`); continue; }
      usedImages.add(got.url);
      if (hit.pageURL) usedImages.add(hit.pageURL);
      rememberSource(hit.pageURL, String(hit.id || pixabayId(hit.pageURL)));
      return { ...got, source: "Pixabay", pixabay: true };
    }
    if (!hits.length) log("pixabay: no hits for query");
  } catch (e) { log(`pixabay ${e.message}`); }
  return null;
}
async function jpegUnder(buf, width = 1200, maxBytes = 200 * 1024) {
  let quality = 82;
  let out = await sharp(buf).rotate().resize({ width, withoutEnlargement: true }).jpeg({ quality, mozjpeg: true }).toBuffer();
  let w = width;
  while (out.length > maxBytes && quality > 48) {
    quality -= 8;
    out = await sharp(buf).rotate().resize({ width: w, withoutEnlargement: true }).jpeg({ quality, mozjpeg: true }).toBuffer();
  }
  while (out.length > maxBytes && w > 800) {
    w -= 100;
    out = await sharp(buf).rotate().resize({ width: w, withoutEnlargement: true }).jpeg({ quality: 60, mozjpeg: true }).toBuffer();
  }
  return out;
}

async function candidates(query, aspect, n = 4, { skipPixabay = false } = {}) {
  const out = [];
  const qs = [...new Set([query, query.split(" ").slice(0, 2).join(" ")])];
  for (const q of qs) {
    const lists = [];
    if (PIXABAY && !skipPixabay) {
      try {
        const orient = aspect === "tall" ? "vertical" : "horizontal";
        const hits = await pixabaySearch(q, { orientation: orient, perPage: 15 });
        lists.push(hits.map((p) => ({
          url: p.largeImageURL || p.webformatURL,
          w: p.imageWidth,
          h: p.imageHeight,
          title: p.tags || "",
          credit: "Pixabay",
          pageURL: p.pageURL,
          sourceId: String(p.id || ""),
        })).filter((x) => x.url && !usedImages.has(x.url) && !usedImages.has(x.pageURL) && !usedImages.has(`pixabay:${x.sourceId}`)));
      } catch (e) { log(`pixabay ${e.message}`); }
    }
    if (PEXELS) {
      try {
        const orient = aspect === "tall" ? "portrait" : "landscape";
        const u = `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=15&orientation=${orient}`;
        const r = await fetch(u, { headers: { Authorization: PEXELS, "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
        if (r.ok) lists.push((await r.json()).photos.map((p) => ({
          url: p.src?.large2x || p.src?.large || p.src?.original,
          w: p.width,
          h: p.height,
          title: `${p.alt || ""} ${p.photographer || ""}`,
          credit: `Photo by ${p.photographer} on Pexels`,
        })).filter((x) => x.url));
        else log(`pexels ${r.status}`);
      } catch (e) { log(`pexels ${e.message}`); }
    }
    if (!openverseBlocked) {
      try {
        const u = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license=cc0,pdm&category=photograph&page_size=20&mature=false${aspect ? `&aspect_ratio=${aspect}` : ""}`;
        const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
        if (r.status === 403 || r.status === 429) { openverseBlocked = true; log(`openverse ${r.status}; using Wikimedia Commons only`); }
        else if (r.ok) lists.push((await r.json()).results.map((x) => ({ url: x.url, w: x.width, h: x.height, title: `${x.title} ${(x.tags || []).map((t) => t.name).join(" ")}`, credit: `${x.title || "Photo"}${x.creator ? ` by ${x.creator}` : ""}, ${String(x.license).toUpperCase()} via Openverse` })));
        else log(`openverse ${r.status}`);
      } catch (e) { log(`openverse ${e.message}`); }
    }
    try {
      const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=30&gsrsearch=${encodeURIComponent(q + " filetype:bitmap filemime:jpeg")}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1600`;
      const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
      if (r.ok) {
        const pages = Object.values((await r.json()).query?.pages || {});
        lists.push(pages.map((p) => ({ p, ii: p.imageinfo?.[0] })).filter(({ ii }) => ii && /^(cc0|public domain|pd)/i.test(ii.extmetadata?.LicenseShortName?.value || ""))
          .map(({ p, ii }) => ({ url: ii.thumburl || ii.url, w: ii.width, h: ii.height, title: `${p.title} ${(ii.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, "").slice(0, 200)}`, credit: `${p.title.replace(/^File:/, "").replace(/\.\w+$/, "")}, ${ii.extmetadata.LicenseShortName.value}, Wikimedia Commons` })));
      }
    } catch (e) { log(`commons ${e.message}`); }
    for (const x of lists.flat()) {
      if (out.length >= n) break;
      if (!x.url || usedImages.has(x.url) || usedImages.has(x.pageURL) || (x.sourceId && usedImages.has(`pixabay:${x.sourceId}`)) || out.some((o) => o.url === x.url) || JUNK.test(x.title) || Math.min(x.w || 0, x.h || 0) < 600) continue;
      try {
        const r = await fetch(x.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        const meta = await sharp(buf).metadata();
        if (!meta.width || Math.min(meta.width, meta.height) < 540) continue;
        if (await bufferLooksUsed(buf)) continue;
        const thumb = await sharp(buf).rotate().resize(320, 320, { fit: "inside" }).jpeg({ quality: 60 }).toBuffer();
        out.push({ ...x, buf, thumb });
      } catch { /* next */ }
    }
    if (out.length >= n) break;
  }
  return out;
}
// One Gemini vision call picks a fitting photo for every slot (or none).
async function pickImages(slots) {
  const parts = [];
  let text = "Pick photos for a US home & garden article and its Web Story. For each slot below, choose the ONE candidate that is a real photograph clearly showing the described scene (or very close). Reject drawings, posters, scans, documents, specimens, religious or political imagery, close-up faces of identifiable people, images with visible text or logos, and anything off-topic. If no candidate fits, answer -1. Never pick the same candidate for two slots.\n";
  let k = 0;
  for (const s of slots) {
    text += `\nSLOT ${s.key}: "${s.want}". Candidates: ${s.cands.map((c) => { c.id = k++; return `#${c.id}`; }).join(", ") || "none"}`;
    for (const c of s.cands) parts.push({ text: `Candidate #${c.id}:` }, { inline_data: { mime_type: "image/jpeg", data: c.thumb.toString("base64") } });
  }
  text += `\n\nReturn JSON {"picks": {"<slot key>": <candidate number or -1>}}`;
  if (FORCE_PROVIDER === "groq" || GEMINI_DEAD || !KEY) {
    log("image pick skipped (Gemini vision unavailable); using first unused candidate");
    return {};
  }
  try {
    const { out } = await gemini(text, { temperature: 0, models: LITE, parts });
    return out.picks || {};
  } catch (e) { log(`image pick failed: ${e.message}`); return {}; }
}
async function portrait(buf, out, contain = false) {
  mkdirSync(dirname(out), { recursive: true });
  if (!contain) return sharp(buf).rotate().resize(720, 960, { fit: "cover", position: "attention" }).webp({ quality: 72 }).toFile(out);
  const bg = await sharp(buf).rotate().resize(720, 960, { fit: "cover" }).blur(30).modulate({ brightness: 0.85 }).toBuffer();
  const fg = await sharp(buf).rotate().resize(680, 900, { fit: "inside" }).toBuffer();
  return sharp(bg).composite([{ input: fg, gravity: "centre" }]).webp({ quality: 74 }).toFile(out);
}

// ---------- writing an article ----------
// Distinct visual SEO angle for the Web Story (story.metaTitle / story.metaDescription).
function storyAngleFields(a, storyPages) {
  const angle = storyAngle({
    slug: a.slug,
    articleTitle: a.title,
    articleMetaTitle: a.metaTitle,
    coverTitle: storyPages?.[0]?.title,
    cards: storyPages || [],
    proposed: { title: a.storyMetaTitle, description: a.storyMetaDescription },
  });
  return { metaTitle: angle.metaTitle, metaDescription: angle.metaDescription };
}


function frontMatter(a, item, wc, heroCredit, storyPages) {
  const silo = silos.find((s) => s.slug === item.silo);
  const tocMap = new Map((a.toc || []).map((t) => [t.heading.trim(), t.label]));
  const toc = [...a.body.matchAll(/^## (.+)$/gm)].map((m) => ({ id: slugify(m[1].trim()), label: tocMap.get(m[1].trim()) || m[1].trim() }));
  toc.push({ id: "sources", label: "Sources" });
  const angle = storyAngleFields(a, storyPages);
  // Cover headline must be clearly shorter than the article title (João, 17/12/2026).
  if (storyPages?.[0] && String(storyPages[0].title || "").trim().length > String(a.title || "").trim().length - 5) storyPages[0].title = angle.metaTitle;
  const fm = {
    layout: "layouts/article.njk", tags: "guide", title: a.title, metaTitle: a.metaTitle, storyTitle: angle.metaTitle, description: a.description, dek: a.dek,
    silo: item.silo, siloName: silo ? silo.name : item.silo, date: TODAY, updated: TODAY, readTime: `${Math.max(4, Math.round(wc / 200))} min read`,
    authorId: assignAuthor(item.silo, a.slug),
    hero: `/assets/images/guide-${a.slug}`, heroHeight: 900, heroAlt: a.heroAlt, heroCaption: heroCredit.startsWith("Daily Insight Desk") ? "Illustration by Daily Insight Desk." : `Stock photo: ${heroCredit}`,
    ogImage: `/assets/images/guide-${a.slug}-1600.webp`, ogAlt: a.heroAlt, permalink: `/${item.silo}/${a.slug}/`,
    story: {
      slug: a.slug,
      ...angle,
      ...(item.product ? { product: item.product } : {}),
      pages: storyPages,
    },
    related: a.related.slice(0, 3), toc, faq: a.faq.map((f) => ({ q: f.q, a: f.a })),
    ...(item.cluster ? { cluster: item.cluster, clusterRole: item.role || "support" } : {}),
    autowriter: { provider: a._provider || "gemini", model: a._model, queueId: item.id },
  };
  return yaml.dump(fm, { lineWidth: -1, noRefs: true, quotingType: '"' }).replace(/^(date|updated): ["']?(\d{4}-\d\d-\d\d)["']?$/gm, "$1: $2");
}

const GROQ_DRAFT_HINT = `
CRITICAL FOR THIS DRAFT:
- The "body" field MUST be 1,750-2,510 words of markdown, aiming for 1,900-2,300: short-answer opening, 6-8 H2 sections of roughly 220-320 words each with practical steps/examples, Bottom line at the end, FAQ as a separate field. Count the words before you return. A body outside that range will be rejected and retried.
- "storyMetaTitle" MUST be the Web Story's own short, catchy English title (storyTitle), 25-45 characters, clearly different from the article title.
- Do not put "## Sources", "## FAQ", or "## Frequently asked questions" in the body; those belong in the faq and sources JSON fields.
- Include at least one ### heading, 5+ ## sections, and open with "## The short answer" followed by a 40-60 word paragraph.
- "faq" must have 4-6 items and "story" must have exactly 7 cards as top-level JSON fields (not body sections).
- "description" must be 140-160 characters.
- If a product is provided, include the exact {% product "..." %} line once and at least two in-sentence affiliate Markdown CTAs.
- Include 3-6 in-sentence internal links to existing article URLs from the list.
- End the body with a "## Bottom line" section (2-3 direct sentences giving the verdict/takeaway; no new numbers/prices/ratings, no brand claims, no "tested").
`;

/** Keep the article title grammatical even when the queue topic is a raw keyword. */
function fixDraftTitle(a, item) {
  for (const k of ["title", "metaTitle"]) {
    if (typeof a[k] !== "string" || !a[k].trim()) continue;
    const fixed = grammarTitle(a[k]);
    if (fixed !== a[k].trim() && (k === "title" || fixed.length <= 65)) {
      log(`grammar-fixed ${k}: "${a[k]}" -> "${fixed}"`);
      a[k] = fixed;
    }
  }
  if (item && typeof item.topic === "string") {
    const t = grammarTitle(item.topic);
    if (t !== item.topic) { log(`grammar-fixed topic: "${item.topic}" -> "${t}"`); item.topic = t; }
  }
}

async function draft(item, existing, feedback, provider) {
  let prompt = buildPrompt(item, existing, feedback);
  if (provider === "groq" || FORCE_PROVIDER === "groq") prompt += GROQ_DRAFT_HINT;
  const { provider: usedProvider, model, out } = process.env.AW_FAKE_DRAFT
    ? { provider: "fake", model: "fake", out: JSON.parse(readFileSync(process.env.AW_FAKE_DRAFT, "utf8")) }
    : await complete(prompt, { provider, reasoning: provider === "groq" ? "medium" : undefined });
  out._provider = usedProvider;
  out._model = model;
  fixDraftTitle(out, item);
  out.slug = slugify(out.slug || out.title || item.topic);
  out.related = (out.related || []).filter((r) => existing.some((g) => g.url === r.href));
  // verify sources; unlink any failing or non-authority URL
  const okSources = [];
  for (const s of (out.sources || []).slice(0, 6)) {
    if (okSources.length >= 3) break;
    let host = ""; try { host = new URL(s.url).hostname; } catch {}
    const allowed = host && !BANNED_HOST.test(host) && !AFFIL_HOSTS.some((h) => host.endsWith(h));
    if (allowed && await urlOk(s.url)) { if (new URL(s.url).pathname.replace(/\/+$/, "") === "") s.name = String(s.name).split(",")[0] + " (home page)"; okSources.push(s); } else log(`dropping source ${s.url}`);
  }
  out.sources = okSources;
  const okSet = new Set(okSources.map((s) => s.url));
  out.body = String(out.body || "").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m, t, u) => (okSet.has(u) ? m : t));
  return out;
}

async function rescueSources(a) {
  log("no source verified; asking for replacement sources");
  try {
    const { out } = await complete(`For a US home & garden article titled "${a.title}" (${a.description}), list 8 real, stable, neutral authority web pages (specific pages, not home pages) (US .gov, .edu extension service, or official manufacturer care page) that support general advice in it. Prefer top-level pages that certainly exist. Return JSON {"sources":[{"name":"Publisher, page title","url":"https://...","note":"one sentence on what it supports"}]}`, { temperature: 0.2, models: LITE });
    const ok = [];
    for (const s of out.sources || []) {
      if (ok.length >= 2) break;
      let host = ""; try { host = new URL(s.url).hostname; } catch {}
      if (host && new URL(s.url).pathname.replace(/\/+$/, "") !== "" && !BANNED_HOST.test(host) && await urlOk(s.url)) ok.push(s);
    }
    return ok;
  } catch (e) { log(`rescue failed: ${e.message}`); return []; }
}

// ---------- deterministic fixes (no LLM call) ----------
function guideProduct(g) {
  return String(g?.data?.story?.product || g?.data?.product || "").toLowerCase();
}
function guideIsBlocked(g) {
  if (!g) return false;
  if (["repelnest", "pestpulse"].includes(guideProduct(g))) return true;
  return Boolean(blockedMatch({ id: g.url, topic: g.data?.title, slug: g.url, product: guideProduct(g) }));
}
function splitBodySections(body) {
  return String(body).split(/\n(?=## )/);
}
function sectionHeading(sec) {
  const m = String(sec).match(/^## (.+)$/m);
  return m ? m[1].trim() : "";
}
function isProtectedSection(sec) {
  const h = sectionHeading(sec).toLowerCase();
  return /^the short answer/.test(h) || /^bottom line/.test(h) || /\{%\s*product/.test(sec);
}
function internalTargets(body) {
  return [...new Set(mdLinks(body).filter((l) => l.href.startsWith("/")).map((l) => l.href.split("#")[0]))];
}
function anchorFor(g) {
  let t = String(g.data?.title || "").split(/[?:!|]/)[0].replace(/\s+/g, " ").trim();
  const w = t.split(" ");
  if (w.length > 7) t = w.slice(0, 7).join(" ");
  t = t.split(" ").map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(" ");
  return t || "a related guide";
}

/** Insert missing in-sentence internal links (3-6 total, cluster pillar/sibling) without an LLM call. */
function ensureInternalLinks(a, ctx) {
  if (!a || typeof a.body !== "string") return a;
  const existing = (ctx.existing || []).filter((g) => g.url && !guideIsBlocked(g));
  if (!existing.length) return a;
  const known = new Set((ctx.existing || []).map((g) => g.url));
  const item = ctx.item || {};
  const linked = () => internalTargets(a.body).filter((t) => known.has(t));
  const wanted = [];
  const mates = item.cluster ? clusterMates(item, existing) : { pillar: null, siblings: [] };
  if (mates.pillar && !linked().includes(mates.pillar.url)) wanted.push(mates.pillar);
  if (mates.siblings.length >= 2 && !mates.siblings.some((g) => linked().includes(g.url))) {
    const sib = mates.siblings.find((g) => !linked().includes(g.url));
    if (sib) wanted.push(sib);
  }
  for (const g of selectRelevantGuides(item, existing, 20)) {
    if (new Set([...linked(), ...wanted.map((w) => w.url)]).size >= 3) break;
    if (linked().includes(g.url) || wanted.some((w) => w.url === g.url)) continue;
    wanted.push(g);
  }
  const todo = wanted.filter((g) => !linked().includes(g.url));
  const room = Math.max(0, 6 - linked().length);
  todo.length = Math.min(todo.length, room);
  if (!todo.length) return a;
  const phrases = todo.map((g) => `[${anchorFor(g)}](${g.url})`);
  const list = phrases.length === 1 ? phrases[0] : `${phrases.slice(0, -1).join(", ")} and ${phrases[phrases.length - 1]}`;
  const sentence = `For more detail on related situations, see ${list}.`;
  let idx = a.body.lastIndexOf("\n## Bottom line");
  const prod = a.body.search(/\n\{%\s*(?:product|affiliateBanner)/);
  const cut = [prod >= 0 && (idx < 0 || prod < idx) ? prod : -1].filter((x) => x >= 0);
  if (cut.length) idx = Math.min(...cut);
  if (idx >= 0) a.body = a.body.slice(0, idx).replace(/\s*$/, "") + `\n\n${sentence}\n` + a.body.slice(idx);
  else a.body = a.body.replace(/\s*$/, "") + `\n\n${sentence}\n`;
  log(`auto-inserted internal links: ${todo.map((g) => g.url).join(", ")}`);
  return a;
}

/** Word count used by the short-answer check. */
function shortAnswerWords(x) {
  return String(x).replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").split(/\s+/).filter(Boolean).length;
}

/**
 * Shorten a paragraph to at most `max` words while keeping at least `min`.
 * 1) drop trailing sentences; 2) cut the next sentence at a clause boundary (, ; : dash);
 * 3) cut trailing words. Returns "" when no cut lands inside the range.
 */
function shortenParagraph(para, min, max, count) {
  const text = String(para || "").trim();
  if (count(text) <= max) return text;
  const finish = (x) => {
    let y = x.trim().replace(/[,;:\u2013\u2014-]+$/, "").trim();
    if (!/[.!?]$/.test(y)) y += ".";
    return y;
  };
  const sentences = text.match(/[^.!?]+[.!?]+(\s+|$)/g) || [text];
  let keep = "";
  let next = "";
  for (const snt of sentences) {
    const cand = (keep + " " + snt).trim();
    if (count(cand) > max) { next = snt.trim(); break; }
    keep = cand;
  }
  if (keep && count(keep) >= min) return keep.trim();
  // Clause cut inside the sentence that overflowed.
  if (next) {
    const pieces = next.split(/(?<=[,;:\u2014])\s+|\s+\u2013\s+/);
    let part = keep;
    for (const piece of pieces) {
      const cand = (part + " " + piece).trim();
      if (count(finish(cand)) > max) break;
      part = cand;
    }
    const cut = finish(part);
    if (part && part !== keep && count(cut) >= min && count(cut) <= max) return cut;
  }
  // Word cut: drop trailing words of the whole paragraph down to the range.
  const tokens = text.split(/\s+/).filter(Boolean);
  for (let n = tokens.length - 1; n > 0; n--) {
    const cand = finish(tokens.slice(0, n).join(" "));
    const c = count(cand);
    if (c > max) continue;
    if (c < min) break;
    // avoid ending on a dangling connector
    const last = tokens[n - 1].replace(/[^a-z']/gi, "").toLowerCase();
    if (/^(a|an|the|and|or|but|to|of|for|with|in|on|at|by|from|as|that|which|is|are|be|your|its|their)$/.test(last)) continue;
    return cand;
  }
  return "";
}

/** Trim a too-long short-answer paragraph into the 40-60 word range. */
function fixShortAnswerLength(a) {
  const body = a.body;
  const m = body.match(/^(\s*## The short answer\n+)([^\n]+)/i);
  if (!m) return;
  const para = m[2];
  const n = shortAnswerWords(para);
  if (n <= 60) return;
  const keep = shortenParagraph(para, 40, 60, shortAnswerWords);
  if (keep && shortAnswerWords(keep) >= 40 && shortAnswerWords(keep) <= 60) {
    a.body = body.replace(m[0], () => m[1] + keep);
    log(`auto-trimmed short answer from ${n} to ${shortAnswerWords(keep)} words`);
  }
}

/** Trim a "## Bottom line" section that is a little over 80 words (up to 120) into 25-80. */
function fixBottomLineLength(a) {
  const secs = splitBodySections(a.body);
  const i = secs.findIndex((sec, k) => k > 0 && /^bottom line$/i.test(sectionHeading(sec)));
  if (i < 0 || i !== secs.length - 1) return;
  const lines = secs[i].split("\n");
  const content = lines.slice(1).join("\n").trim();
  if (!content || /\n\s*\n/.test(content) || /^([-*]|\d+\.|\||#)/m.test(content)) return; // only a single plain paragraph
  const n = words(content);
  if (n <= 80 || n > 120) return;
  const keep = shortenParagraph(content.replace(/\s*\n\s*/g, " "), 25, 80, words);
  if (keep && words(keep) >= 25 && words(keep) <= 80) {
    secs[i] = lines[0] + "\n\n" + keep + "\n";
    a.body = secs.join("\n");
    log(`auto-trimmed Bottom line from ${n} to ${words(keep)} words`);
  }
}

/** Add one H3 inside the longest middle section when the draft has none. */
function ensureH3(a) {
  if (/^### /m.test(a.body)) return;
  const secs = splitBodySections(a.body);
  let best = -1, bestLen = 0;
  secs.forEach((sec, i) => {
    if (i === 0 || isProtectedSection(sec) || !/^## /.test(sec)) return;
    if (sec.split(/\n\s*\n/).length < 3) return;
    const len = words(sec);
    if (len > bestLen) { bestLen = len; best = i; }
  });
  if (best < 0) return;
  const paras = secs[best].split(/\n\s*\n/);
  let at = -1;
  for (let i = Math.max(2, Math.floor(paras.length / 2)); i < paras.length; i++) {
    if (paras[i] && !/^(#|-|\*|\||\{%|>|\d+\.)/.test(paras[i].trim())) { at = i; break; }
  }
  if (at < 0) return;
  paras.splice(at, 0, "### A closer look");
  secs[best] = paras.join("\n\n");
  a.body = secs.join("\n");
  log("auto-inserted an H3 subsection");
}

/** Remove whole trailing paragraphs from the longest unprotected sections until the body fits. */
function trimLongBody(a) {
  const start = words(a.body);
  let guard = 0;
  while (words(a.body) > MAX_WORDS && guard++ < 40) {
    const secs = splitBodySections(a.body);
    const order = secs.map((sec, i) => ({ i, len: words(sec) }))
      .filter(({ i }) => i > 0 && /^## /.test(secs[i]) && !isProtectedSection(secs[i]))
      .sort((x, y) => y.len - x.len);
    let removed = false;
    for (const { i } of order) {
      const blocks = secs[i].split(/\n\s*\n/);
      for (let b = blocks.length - 1; b >= 1; b--) {
        const blk = blocks[b].trim();
        if (!blk || /^(#|\||\{%|<)/.test(blk)) continue;
        const bw = words(blk);
        if (bw < 20 || bw > 200) continue;
        if (words(a.body) - bw < 1950) continue;
        const trial = secs.map((sec, k) => (k === i ? blocks.filter((_, j) => j !== b).join("\n\n") : sec)).join("\n");
        const before = internalTargets(a.body).length;
        if (internalTargets(trial).length < Math.min(before, 3)) continue;
        a.body = trial;
        removed = true;
        break;
      }
      if (removed) break;
    }
    if (!removed) break;
  }
  if (words(a.body) !== start) log(`auto-trimmed long body from ${start} to ${words(a.body)} words`);
}

function deterministicFixes(a, ctx) {
  if (!a || typeof a.body !== "string") return a;
  ensureInternalLinks(a, ctx);
  fixShortAnswerLength(a);
  fixBottomLineLength(a);
  ensureH3(a);
  trimLongBody(a);
  const known = new Set(ctx.existing.map((g) => g.url));
  const seen = new Set();
  let n = 0;
  a.body = a.body.replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, (m, t, href) => {
    const target = href.split("#")[0];
    if (!known.has(target) || seen.has(target) || n >= 6) return t;
    seen.add(target); n++;
    return m;
  });
  return a;
}

function lengthScore(a) {
  const wc = words(a?.body || "");
  if (wc < MIN_WORDS) return MIN_WORDS - wc;
  if (wc > MAX_WORDS) return wc - MAX_WORDS;
  return 0;
}

function bodyOutline(body) {
  return splitBodySections(body).map((sec, i) => `${i}: ## ${sectionHeading(sec) || "(intro)"} (${words(sec)} words)`).join("\n");
}

/**
 * Targeted repair: the model returns only the sections/fields to change, and the
 * code applies them. The rest of the draft (and its length) stays stable,
 * instead of a full rewrite that swings the word count.
 */
async function repairDraft(a, errs, item, existing, provider) {
  log(`repairing ${provider} draft (${errs.length} checks)`);
  const curWc = words(a.body || "");
  const target = 2100;
  const wcNote = curWc < MIN_WORDS
    ? `Current body word count is ${curWc} words. It must be ${MIN_WORDS}-${MAX_WORDS}. ADD about ${target - curWc} words (at least ${MIN_WORDS + 60 - curWc}, and do not push the body past 2,400): expand 1-3 existing middle sections with practical steps, examples or criteria, and/or insert 1-2 new H2 sections before "## Bottom line". Do not shorten other sections.`
    : curWc > MAX_WORDS
      ? `Current body word count is ${curWc} words. It must be ${MIN_WORDS}-${MAX_WORDS}. REMOVE about ${curWc - target} words by replacing 1-3 long middle sections with shorter versions. Keep "## The short answer", "## Bottom line" and the product section.`
      : `Current body word count is ${curWc} words, already within ${MIN_WORDS}-${MAX_WORDS}. Do NOT change the length by more than about 80 words in total.`;
  const prompt = `You previously wrote a Daily Insight Desk article as JSON. It failed these quality checks:
- ${errs.join("\n- ")}
${wcNote}

Do NOT rewrite the whole article. Return ONLY a JSON patch with the pieces that must change:
{
  "replace_sections": [{"heading": "exact existing H2 text without ##", "markdown": "the full replacement section, starting with its ## heading"}],
  "insert_sections": [{"markdown": "a full new section starting with ## heading (inserted just before ## Bottom line)"}],
  "short_answer": "optional: replacement paragraph for the 40-60 word paragraph under ## The short answer",
  "fields": {"optional replacements for": "title, metaTitle, description, dek, storyMetaTitle, storyMetaDescription, faq, story, sources, related, heroQuery, heroAlt, midImageSection, midImageQuery, midImageAlt"}
}
Omit arrays/keys you do not need. Never replace "## The short answer" or "## Bottom line" sections unless a listed check is about them; if "## Bottom line" is missing, add it with insert_sections (it is moved to the end automatically).
${BLOCK_RULE} Rules: final body must be 1,750-2,510 words of markdown (aim 1,900-2,300), no filler or repetition. Body opens with "## The short answer" followed by a 40-60 word paragraph, has at least 5 H2 sections and at least one ### subsection, a "## Who it's ideal for" section, and ends with "## Bottom line". No "## Pros and cons", no Sources/FAQ in the body. Product sections are benefits only. Never claim or deny that we tested anything. "storyMetaTitle" is a short, catchy English Web Story title, 25-45 characters, clearly different from the article title. faq has 4-6 items; story has exactly 7 cards; description is 140-160 characters. Keep existing internal links and affiliate CTAs and add missing ones (internal links must use URLs from the article list). ${item.product ? `Keep the exact line {% product "${item.product}" %} once, and in-sentence CTAs to ${PRODUCTS[item.product]?.href || "the product URL"}.` : "Do not add a product shortcode."}

BODY OUTLINE (section index: heading (words)):
${bodyOutline(a.body || "")}

CURRENT JSON:
${JSON.stringify({ ...a, _model: undefined, _provider: undefined, _imageReport: undefined })}
`;
  const { provider: usedProvider, model, out } = await complete(prompt, { provider, temperature: 0.4, reasoning: provider === "groq" ? "medium" : undefined });
  const isPatch = out && (Array.isArray(out.replace_sections) || Array.isArray(out.insert_sections) || typeof out.short_answer === "string" || (out.fields && typeof out.fields === "object"));
  if (!isPatch) {
    // Model returned a full article instead of a patch.
    const merged = { ...a, ...(out || {}), _provider: usedProvider, _model: model, slug: slugify(out?.slug || a.slug || item.topic) };
    if (!Array.isArray(merged.sources) || !merged.sources.length) merged.sources = a.sources || [];
    if (typeof merged.body !== "string") merged.body = a.body;
    return merged;
  }
  const next = { ...a, _provider: usedProvider, _model: model };
  const fields = out.fields && typeof out.fields === "object" ? out.fields : {};
  for (const k of ["title", "metaTitle", "description", "dek", "storyMetaTitle", "storyMetaDescription", "faq", "story", "sources", "related", "heroQuery", "heroAlt", "midImageSection", "midImageQuery", "midImageAlt"]) {
    const v = fields[k] !== undefined ? fields[k] : out[k];
    if (v !== undefined && v !== null && v !== "") next[k] = v;
  }
  if (!Array.isArray(next.sources) || !next.sources.length) next.sources = a.sources || [];
  let secs = splitBodySections(String(a.body || ""));
  const norm = (h) => String(h || "").replace(/^#+\s*/, "").replace(/\s+/g, " ").trim().toLowerCase();
  for (const r of Array.isArray(out.replace_sections) ? out.replace_sections : []) {
    if (!r || typeof r.markdown !== "string" || !/^## /m.test(r.markdown.trim())) continue;
    const idx = secs.findIndex((sec, i) => i > 0 && norm(sectionHeading(sec)) === norm(r.heading));
    if (idx < 0) { log(`repair: section "${r.heading}" not found; skipped replacement`); continue; }
    secs[idx] = r.markdown.trim() + "\n";
  }
  for (const ins of Array.isArray(out.insert_sections) ? out.insert_sections : []) {
    const md = typeof ins === "string" ? ins : ins?.markdown;
    if (typeof md !== "string" || !/^## /m.test(md.trim())) continue;
    const bl = secs.findIndex((sec, i) => i > 0 && /^bottom line$/i.test(sectionHeading(sec)));
    secs.splice(bl >= 0 ? bl : secs.length, 0, md.trim() + "\n");
  }
  let body = secs.join("\n").replace(/\n{3,}/g, "\n\n");
  if (typeof out.short_answer === "string" && out.short_answer.trim()) {
    body = body.replace(/^(\s*## The short answer\n+)([^\n]+)/i, (m, h) => h + out.short_answer.trim());
  }
  secs = splitBodySections(body);
  const bl = secs.findIndex((sec, i) => i > 0 && /^bottom line$/i.test(sectionHeading(sec)));
  if (bl >= 0 && bl !== secs.length - 1) {
    const [b] = secs.splice(bl, 1);
    secs.push(b.trim() + "\n");
    body = secs.join("\n");
  }
  next.body = body;
  log(`targeted repair applied: ${curWc} -> ${words(next.body)} words`);
  return next;
}

async function draftPassing(item, existing, feedback, provider) {
  log(`drafting with ${provider}`);
  let a = await draft(item, existing, feedback, provider);
  a = autoFix(a, { product: item.product, existing });
      a = deterministicFixes(a, { product: item.product, existing, item });
  let errs = checkArticle(a, { product: item.product, existing, item });
  if (!a.sources.length) a.sources = await rescueSources(a);
  if (!a.sources.length) errs.push("none of your source URLs returned HTTP 200; give real, stable .gov/.edu/manufacturer URLs");
  for (let rep = 1; rep <= 2 && errs.length; rep++) {
    log(`${rep === 1 ? "draft 1" : "repair 1"} issues (${provider}): ${errs.join(" | ")}`);
    try {
      const prev = a;
      const prevErrs = errs;
      a = await repairDraft(a, errs, item, existing, provider);
      a = autoFix(a, { product: item.product, existing });
      a = deterministicFixes(a, { product: item.product, existing, item });
      errs = checkArticle(a, { product: item.product, existing, item });
      if (errs.length && (lengthScore(a) > lengthScore(prev) || errs.length > prevErrs.length + 1)) {
        log(`repair did not improve the draft (${words(prev.body)} -> ${words(a.body)} words, ${prevErrs.length} -> ${errs.length} issues); keeping the previous draft`);
        a = prev;
        errs = prevErrs;
      }
      if (!a.sources.length) a.sources = await rescueSources(a);
      if (!a.sources.length) errs.push("no verified sources");
    } catch (e) {
      log(`repair ${rep} failed (${provider}): ${e.message}`);
      break;
    }
  }
  if (errs.length && provider !== "groq") {
    // One more targeted pass before spending a call on a full redraft.
    try {
      log(`repair still has issues (${provider}): ${errs.join(" | ")}; one more targeted repair`);
      const prev = a, prevErrs = errs;
      let b = await repairDraft(a, errs, item, existing, provider);
      b = autoFix(b, { product: item.product, existing });
      b = deterministicFixes(b, { product: item.product, existing, item });
      let bErrs = checkArticle(b, { product: item.product, existing, item });
      if (!b.sources.length) b.sources = await rescueSources(b);
      if (!b.sources.length) bErrs.push("no verified sources");
      if (!bErrs.length || (lengthScore(b) <= lengthScore(prev) && bErrs.length <= prevErrs.length)) { a = b; errs = bErrs; }
    } catch (e) {
      log(`extra targeted repair failed (${provider}): ${e.message}`);
    }
    if (!errs.length) return a;
  }
  if (errs.length) {
    log(`repair still has issues (${provider}): ${errs.join(" | ")}; doing a full redraft`);
    const prev = a, prevErrs = errs;
    a = await draft(item, existing, errs, provider);
    a._prevDraft = { prev, prevErrs };
    a = autoFix(a, { product: item.product, existing });
      a = deterministicFixes(a, { product: item.product, existing, item });
    errs = checkArticle(a, { product: item.product, existing, item });
    if (!a.sources.length) a.sources = await rescueSources(a);
    if (!a.sources.length) errs.push("no verified sources");
    const saved = a._prevDraft;
    delete a._prevDraft;
    if (errs.length && saved && (lengthScore(saved.prev) < lengthScore(a) || (lengthScore(saved.prev) === lengthScore(a) && saved.prevErrs.length < errs.length))) {
      log(`redraft is worse than the earlier draft (${words(a.body)} vs ${words(saved.prev.body)} words); keeping the earlier draft`);
      a = saved.prev; errs = saved.prevErrs;
    }
    if (errs.length) throw new Error(`draft 2 still fails (${provider}): ${errs.join(" | ")}`);
  }
  if (a && a._prevDraft) delete a._prevDraft;
  return a;
}

async function writeArticle(item, existing) {
  assertBudget("writeArticle");
  const providers = writerProviders();
  if (!providers.length) throw Object.assign(new Error("No article writer available (need GEMINI_API_KEY or GROQ_API_KEY)"), { fatal: true });
  let a;
  let lastDraftErr;
  const initialFeedback = item._buildError ? [`The site build failed on the last try; avoid whatever caused this: ${item._buildError.slice(-1200)}`] : undefined;
  for (const provider of providers) {
    try {
      a = await draftPassing(item, existing, initialFeedback, provider);
      log(`accepted draft from ${a._provider} / ${a._model}`);
      break;
    } catch (e) {
      lastDraftErr = e;
      log(`${provider} did not produce a passing draft: ${e.message}`);
      if (e.fatal && !writerProviders().filter((p) => p !== provider).length) throw e;
    }
  }
  if (!a) throw lastDraftErr || new Error("no provider produced a passing draft");
  // images
  const imgDir = join(SRC, "assets", "images");
  const product = item.product ? PRODUCTS[item.product] : null;
  const productImgs = product ? [resolveExistingFile(product.image), ...(product.storyImages || []).map(resolveExistingFile)].filter(Boolean) : [];
  const midProducerFile = producerMidPath(product);
  const midQuery = a.midImageQuery || a.heroQuery;
  let midPixabay = null;
  if (!midProducerFile) midPixabay = await pixabayMidImage(midQuery);
  const slots = [{ key: "hero", want: a.heroAlt || a.heroQuery, cands: await candidates(a.heroQuery, "wide") }];
  for (const c of slots[0].cands) usedImages.add(c.url);
  for (const [i, card] of a.story.entries()) {
    if (card.kind === "product" && productImgs.length) continue;
    const cands = await candidates(card.imageQuery || a.heroQuery, "tall", 3);
    for (const c of cands) usedImages.add(c.url);
    slots.push({ key: `card${i + 1}`, want: card.alt || card.imageQuery, cands });
  }
  if (!midProducerFile && !midPixabay) {
    const midCands = await candidates(midQuery, "wide", 4, { skipPixabay: true });
    for (const c of midCands) usedImages.add(c.url);
    slots.push({ key: "mid", want: a.midImageAlt || midQuery, cands: midCands });
  }
  const picks = await pickImages(slots);
  const chosen = {};
  const taken = new Set();
  for (const s of slots) {
    const c = s.cands.find((x) => x.id === Number(picks[s.key]));
    if (c && !taken.has(c.url)) { chosen[s.key] = c; taken.add(c.url); }
  }
  const silo = silos.find((x) => x.slug === item.silo);
  const fallbacks = [silo?.image, "/assets/images/hero-patio", "/assets/images/still-tools", "/assets/images/still-kitchen", "/assets/images/still-patio"].filter(Boolean)
    .map((b) => srcAsset(b, "-1600.webp")).filter((f, i, arr) => arr.indexOf(f) === i && existsSync(f));
  const unusedFallbacks = [];
  let fb = 0;
  for (const f of fallbacks) {
    if (!(await bufferLooksUsed(readFileSync(f)))) unusedFallbacks.push(f);
  }
  const heroTries = [];
  if (chosen.hero) heroTries.push(chosen.hero);
  for (const c of (slots[0].cands || [])) {
    if (c && !heroTries.includes(c)) heroTries.push(c);
  }
  let hero = null;
  for (const c of heroTries) {
    if (!c?.buf) continue;
    if (await bufferLooksUsed(c.buf)) {
      log(`hero candidate skipped, already used: ${c.pageURL || c.url || "stock"}`);
      continue;
    }
    hero = c;
    break;
  }
  if (!hero && unusedFallbacks.length) {
    hero = { buf: readFileSync(unusedFallbacks.shift()), credit: "Daily Insight Desk illustration", house: true };
  }
  if (!hero) throw new Error("no unused hero image available (stock and site illustrations already used)");
  for (const w of [1600, 800]) {
    await heroSharp(hero.buf, w).toFile(join(imgDir, `guide-${a.slug}-${w}.webp`));
  }
  await sharp(hero.buf).rotate().resize(1600, Math.round((1600 * 9) / 16), { fit: "cover", position: "attention" }).jpeg({ quality: 84 }).toFile(join(imgDir, `guide-${a.slug}-1600.jpg`));
  await rememberHero({
    slug: a.slug,
    file: join(imgDir, `guide-${a.slug}-1600.webp`),
    buf: readFileSync(join(imgDir, `guide-${a.slug}-1600.webp`)),
    sourceUrl: hero.pageURL || "",
    sourceId: hero.sourceId || pixabayId(hero.pageURL),
  });
  const imageReport = [`hero: ${hero.house ? "site illustration (no fitting stock photo)" : "stock photo"}`];
  const storyPages = [];
  const storyKinds = [];
  const tones = ["ink", "moss"];
  for (const [i, card] of a.story.entries()) {
    const out = join(imgDir, "stories", a.slug, `p${i + 1}.webp`);
    let alt = card.alt;
    if (card.kind === "product" && productImgs.length) {
      await portrait(readFileSync(productImgs.shift()), out, true);
      alt = `Seller photo: ${product.name}. ${product.alt || ""}`.trim();
      storyKinds[i] = "product";
      imageReport.push(`card ${i + 1}: seller photo`);
    } else if (chosen[`card${i + 1}`]) {
      await portrait(chosen[`card${i + 1}`].buf, out);
      storyKinds[i] = "stock";
      imageReport.push(`card ${i + 1}: stock photo`);
    } else {
      const f = fallbacks[fb++ % fallbacks.length];
      await portrait(readFileSync(f), out, true);
      alt = "Illustration of home and garden tools";
      storyKinds[i] = "fallback";
      imageReport.push(`card ${i + 1}: site illustration (no fitting stock photo)`);
    }
    storyPages.push({ id: slugify(card.id || `card-${i + 1}`) || `card-${i + 1}`, title: card.title, text: card.text, image: `/assets/images/stories/${a.slug}/p${i + 1}.webp`, imageWidth: 720, imageHeight: 960, alt, tone: tones[i % 2] });
  }
  const wc = words(a.body);
  let mid = null;
  if (midProducerFile) {
    mid = { buf: readFileSync(midProducerFile), credit: product.caption || "Seller photo.", product, source: "producer photo" };
  } else if (midPixabay) {
    mid = midPixabay;
  } else if (chosen.mid) {
    mid = { ...chosen.mid, source: "stock photo" };
  } else if (fallbacks.length) {
    mid = unusedFallbacks.length
      ? { buf: readFileSync(unusedFallbacks.shift()), credit: "Daily Insight Desk illustration", house: true, source: "site illustration (no fitting stock photo)" }
      : null;
  }
  if (mid && await bufferLooksUsed(mid.buf)) {
    log(`mid image skipped, matches an existing hero`);
    mid = null;
  }
  if (mid) {
    const alt = a.midImageAlt || (mid.product && product.alt) || a.heroAlt || "Photograph illustrating this guide";
    if (mid.pixabay) {
      const dir = join(imgDir, "articles");
      mkdirSync(dir, { recursive: true });
      const jpg = await jpegUnder(mid.buf);
      writeFileSync(join(dir, `${a.slug}.jpg`), jpg);
      const meta = await sharp(jpg).metadata();
      const page = mid.pageURL || "https://pixabay.com/";
      a.body = insertMidImage(a.body, midFigureHtml({
        src: `/assets/images/articles/${a.slug}.jpg`,
        alt,
        width: meta.width,
        height: meta.height,
        captionHtml: `Photo: <a href="${esc(page)}" rel="nofollow noopener" target="_blank">Pixabay</a>`,
      }), a.midImageSection);
      imageReport.push(`mid-article: Pixabay (${page})`);
    } else {
      const midBase = `guide-${a.slug}-mid`;
      const midH = Math.round((1600 * 9) / 16);
      const fit = mid.product || mid.house ? "contain" : "cover";
      for (const w of [1600, 800]) {
        await sharp(mid.buf).rotate().resize(w, Math.round((w * 9) / 16), {
          fit,
          position: "attention",
          background: { r: 247, g: 243, b: 234, alpha: 1 },
        }).webp({ quality: 72 }).toFile(join(imgDir, `${midBase}-${w}.webp`));
      }
      const caption = mid.product
        ? (product.caption || "Seller photo.")
        : (mid.house || String(mid.credit || "").startsWith("Daily Insight Desk"))
          ? "Illustration by Daily Insight Desk."
          : `Stock photo: ${mid.credit}`;
      a.body = insertMidImage(a.body, midFigureHtml({
        src800: `/assets/images/${midBase}-800.webp`,
        src1600: `/assets/images/${midBase}-1600.webp`,
        alt,
        width: 1600,
        height: midH,
        caption,
        product: mid.product || null,
      }), a.midImageSection);
      imageReport.push(`mid-article: ${mid.source}`);
    }
  }
  a._imageReport = imageReport;
  if (hero.house) a.heroAlt = silo?.alt || "Illustration of home and garden tools";
  // The story cover (listing card + poster-portrait-src + og:image) must be one of this story's OWN slide
  // images. Never use a shared site-illustration fallback as the cover (that made many cards look identical):
  // prefer the first real stock photo, then a seller photo, and only then fall back to slide 1.
  let coverIdx = storyKinds.indexOf("stock");
  if (coverIdx < 0) coverIdx = storyKinds.indexOf("product");
  if (coverIdx < 0) coverIdx = 0;
  imageReport.push(`story cover: card ${coverIdx + 1} (${storyKinds[coverIdx] || "unknown"})`);
  // Byte-for-byte copy: sharp().toFile() re-encodes WebP and fails check-site.js Buffer.equals.
  copyFileSync(join(imgDir, "stories", a.slug, `p${coverIdx + 1}.webp`), join(imgDir, "stories", `${a.slug}.webp`));
  // Place three product-specific affiliate banners (intro / mid / end) after images
  // are in, and before the Sources section is appended.
  if (item.product) {
    a.body = insertAffiliateBanners(a.body, item.product);
  }
  // body + sources section
  const sourcesNote = item.product ? "\n\nProduct details come from the seller's page and can change.\n" : "\n";
  const sourcesMd = `## Sources\n\n${a.sources.map((s) => `- [${s.name}](${s.url}). ${s.note}`).join("\n")}${sourcesNote}`;
  const md = `---\n${frontMatter(a, item, wc, hero.credit, storyPages)}---\n\n${a.body.trim()}\n\n${sourcesMd}`;
  const dir = join(SRC, item.silo);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${a.slug}.md`), md);
  const internal = new Set(mdLinks(a.body).filter((l) => l.href.startsWith("/")).map((l) => l.href)).size;
  return { a, url: `/${item.silo}/${a.slug}/`, file: join(dir, `${a.slug}.md`), wc, internal };
}

// ---------- backlinks from older articles ----------
async function addBacklinks(newUrl, a, existing, item = {}) {
  const cands = [];
  const hubUrl = item.cluster && item.role !== "pillar" ? clusterMates(item, existing).pillar?.url : null;
  const ordered = hubUrl ? [...existing.filter((g) => g.url === hubUrl), ...existing.filter((g) => g.url !== hubUrl)] : existing;
  for (const g of ordered) {
    if (g.raw.includes(`](${newUrl})`)) continue;
    const paras = g.body.split("\n").map((t, i) => ({ i, t })).filter((p) => p.t.length > 120 && !/^(#|-|\*|\{%|\||>|\d+\.|<)/.test(p.t) && (p.t.match(/\]\(/g) || []).length < 2);
    for (const p of paras.slice(0, 8)) cands.push({ file: g.file.slice(ROOT.length + 1), line: p.i, text: p.t });
  }
  if (!cands.length) return [];
  // Groq free tier rejects requests over ~8K tokens: when Gemini cannot take this
  // call, send only the most related articles and shorten long paragraphs.
  const groqOnly = !geminiUsable() && canUseGroq();
  let pool = cands;
  if (groqOnly) {
    const keys = new Set(`${a.title} ${a.slug} ${item.keyword || ""}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
    const score = (file) => [...keys].filter((k) => file.toLowerCase().includes(k)).length;
    const files = [...new Set(cands.map((c) => c.file))].sort((x, y) => score(y) - score(x));
    const keep = new Set(files.slice(0, 12));
    pool = cands.filter((c) => keep.has(c.file)).map((c) => ({ ...c, text: c.text.length > 420 ? c.text.slice(0, 420).replace(/\s+\S*$/, "") : c.text }));
    // paragraph text is cut, so phrases must still be found in the original paragraph later
    const size = pool.reduce((n, c) => n + c.text.length, 0);
    if (!pool.length || size > 16000) { log(`backlink call skipped: only Groq available and candidate list is ${size} chars`); return []; }
    log(`backlink call shrunk for Groq: ${cands.length} -> ${pool.length} paragraphs (${size} chars)`);
  }
  const prompt = `A new article was published: "${a.title}" at ${newUrl}. Summary: ${a.description}
From the paragraphs below (from OTHER articles on the same site), pick up to 3 where a reader would genuinely benefit from a link to the new article.${hubUrl ? ` Strongly prefer a paragraph from the cluster pillar (${hubUrl}); include it if any paragraph there fits.` : ""} For each, return an EXACT phrase copied character-for-character from that paragraph (2-7 words, not already inside [...](...), not a heading) that naturally describes the new article's topic. At most one per file. If nothing fits naturally, return fewer or none. Do not rewrite anything.
Return JSON: {"links":[{"file":"","line":0,"phrase":""}]}
PARAGRAPHS:
${pool.map((c) => JSON.stringify(c)).join("\n")}`;
  let out;
  try { out = (await complete(prompt, { temperature: 0.2, models: LITE })).out; } catch (e) { log(`backlink call failed: ${e.message}`); return []; }
  const done = [];
  const seen = new Set();
  for (const l of (out.links || []).slice(0, 3)) {
    const c = cands.find((x) => x.file === l.file && x.line === l.line);
    const phrase = String(l.phrase || "");
    if (!c || seen.has(c.file) || phrase.split(/\s+/).length < 2 || phrase.split(/\s+/).length > 8) continue;
    const idx = c.text.indexOf(phrase);
    if (idx < 0 || c.text.indexOf(phrase, idx + 1) >= 0) continue;
    const inLink = mdLinks(c.text).some((m) => idx < m.index + m.full.length && idx + phrase.length > m.index);
    if (inLink) continue;
    const path = join(ROOT, c.file);
    const raw = readFileSync(path, "utf8");
    if (raw.split(c.text).length !== 2) continue;
    const newText = c.text.slice(0, idx) + `[${phrase}](${newUrl})` + c.text.slice(idx + phrase.length);
    writeFileSync(path, raw.replace(c.text, () => newText));
    seen.add(c.file);
    done.push({ file: c.file, phrase });
  }
  return done;
}

function removeSoon(topic) {
  const p = join(SRC, "_data", "silos.js");
  const raw = readFileSync(p, "utf8");
  const lines = raw.split("\n").filter((l) => l.trim() !== `${JSON.stringify(topic)},` && l.trim() !== JSON.stringify(topic));
  writeFileSync(p, lines.join("\n"));
}

function build() {
  try { sh("rm -rf _site && npx eleventy --quiet && node scripts/check-site.js"); return null; }
  catch (e) { return `${e.stdout || ""}\n${e.stderr || ""}`.trim().slice(-3000); }
}

function recordMade(n) {
  if (!process.env.GITHUB_OUTPUT) return;
  appendFileSync(process.env.GITHUB_OUTPUT, `made=${n}\n`);
}

function pushBranch() {
  if (!process.env.GITHUB_ACTIONS) return;
  try {
    sh("git push -u origin HEAD");
    log("pushed branch so a job timeout cannot lose this draft");
  } catch (e) {
    log(`push failed: ${String(e.stderr || e.message).replace(/\s+/g, " ").slice(0, 200)}`);
  }
}

// ---------- main ----------
if (TEST_PIXABAY) {
  const query = process.argv.slice(3).join(" ").trim() || "garden hose";
  if (!PIXABAY) { console.error("PIXABAY_API_KEY is missing"); process.exit(1); }
  log(`pixabay dry run, query: ${query}`);
  const hit = await pixabayMidImage(query);
  if (!hit) { console.error("No Pixabay photo found"); process.exit(1); }
  const tmp = mkdtempSync(join(tmpdir(), "pixabay-test-"));
  const jpg = await jpegUnder(hit.buf);
  const dest = join(tmp, "sample.jpg");
  writeFileSync(dest, jpg);
  const meta = await sharp(jpg).metadata();
  console.log(JSON.stringify({
    query,
    pageURL: hit.pageURL,
    tags: hit.tags,
    sourceWidth: hit.w,
    sourceHeight: hit.h,
    output: dest,
    outputWidth: meta.width,
    outputHeight: meta.height,
    bytes: jpg.length,
  }, null, 2));
  process.exit(0);
}

loadHeroRegistry();
await fillHeroDhashes();
await indexPublishedImages();
writeHeroRegistry();
const queue = JSON.parse(readFileSync(QUEUE, "utf8"));
if (skipBlockedQueueItems(queue, log, "blocklist")) writeQueueFile(QUEUE, queue);
{
  let fixedTopics = 0;
  for (const it of queue.items || []) {
    if ((it.status !== "todo" && it.status !== "pending") || typeof it.topic !== "string") continue;
    const t = grammarTitle(it.topic);
    if (t !== it.topic) { log(`queue title fixed: "${it.topic}" -> "${t}"`); it.topic = t; fixedTopics++; }
  }
  if (fixedTopics) writeQueueFile(QUEUE, queue);
}

const results = [];
let made = 0;
let fatalStop = "";
log(`writers ready: gemini=${KEY ? "yes" : "no"} groq=${GROQ_KEY ? "yes" : "no"} force=${FORCE_PROVIDER || "off"} groqModels=${GROQ_MODELS.join(",")} groqTpm=${GROQ_TPM}`);
let itemsStarted = 0;
const maxStart = FORCE_PROVIDER === "groq" || !KEY ? COUNT : COUNT + 2;
for (const item of queue.items) {
  if (made >= COUNT) break;
  if (fatalStop) { log("stopping run: " + fatalStop); break; }
  if (GROQ_DEAD && (FORCE_PROVIDER === "groq" || !KEY || GEMINI_DEAD)) {
    log("stopping run: Groq rate-limited, " + GROQ_DEAD);
    break;
  }
  if (item.status !== "todo") continue;
  {
    const blocked = blockedMatch(item);
    if (blocked) {
      log(`skip ${item.id}: blocked by blocklist.json ("${blocked}")`);
      item.status = "skipped"; item.skippedReason = `blocked: ${blocked}`;
      writeQueueFile(QUEUE, queue);
      continue;
    }
  }
  if ((process.env.SKIP_IDS || "").split(",").includes(item.id)) { log(`skip ${item.id}: already drafted in an open PR`); continue; }
  if (item.demand?.level === "none") { log(`skip ${item.id}: no search demand and no usable on-topic variant`); continue; }
  if (item.product && !PRODUCTS[item.product]) { log(`skip ${item.id}: product ${item.product} is not in products.js`); continue; }
  if (itemsStarted >= maxStart) {
    log(`stopping after ${itemsStarted} attempted topic(s); not walking the rest of the queue`);
    break;
  }
  // Keep ~12 minutes for one more topic, or stop if the job budget is almost gone.
  const minToStart = made > 0 ? Math.min(ARTICLE_LIMIT_MS, 12 * 60_000) : 3 * 60_000;
  if (jobRemainingMs() < minToStart) {
    log(`stopping with ${Math.round(jobRemainingMs() / 1000)}s left in job; not enough time to start ${item.id}`);
    break;
  }
  itemsStarted++;
  articleDeadline = Date.now() + Math.min(ARTICLE_LIMIT_MS, Math.max(3 * 60_000, remainingMs() - 60_000));
  log(`writing ${item.id}: ${item.topic} (article budget ${Math.round((articleDeadline - Date.now()) / 1000)}s)`);
  let ok = false;
  let attemptNote = null;
  for (let attempt = 0; attempt < 2 && !ok && !fatalStop; attempt++) {
    if (attempt > 0) {
      if (budgetMessage()) {
        log(`skipping retry for ${item.id}: ${budgetMessage()}`);
        break;
      }
      if (remainingMs() < 3 * 60_000) {
        log(`skipping retry for ${item.id}: only ${Math.round(remainingMs() / 1000)}s left`);
        break;
      }
    }
    try {
      const existing = guides();
      if (attemptNote) item._buildError = attemptNote;
      const r = await writeArticle(item, existing);
      const backs = await addBacklinks(r.url, r.a, existing, item);
      try {
        const extra = ensureReverseLinks(r.file, { minimum: 2 });
        backs.push(...extra);
        if (extra.length) log("reverse links added: " + extra.map((x) => x.file).join(", "));
      } catch (e) {
        log("reverse links failed: " + e.message);
      }
      removeSoon(item.topic);
      const err = build();
      if (err) throw Object.assign(new Error("build failed"), { buildLog: err });
      item.status = "done"; item.slug = r.a.slug; item.url = r.url; item.date = TODAY; delete item._buildError;
      writeFileSync(QUEUE, `{\n  "_readme": ${JSON.stringify(queue._readme)},\n  "items": [\n${queue.items.map((x) => `    ${JSON.stringify(x)}`).join(",\n")}\n  ]\n}\n`);
      sh(`git add -A src scripts/autowriter/queue.json scripts/autowriter/hero-registry.json && git commit -q -m ${JSON.stringify(`Autowriter: ${r.a.title}`)}`);
      results.push({ ...r, backs, provider: r.a._provider, model: r.a._model, sources: r.a.sources.length, images: r.a._imageReport });
      made++; ok = true;
      recordMade(made);
      pushBranch();
      log(`done ${r.url} via ${r.a._provider}/${r.a._model} (${r.wc} words, ${r.internal} internal links, ${backs.length} backlinks)`);
    } catch (e) {
      log(`attempt ${attempt + 1} failed for ${item.id}: ${e.message}`);
      if (e.buildLog) {
        for (const line of String(e.buildLog).split(/\n/).filter(Boolean).slice(-20)) log(`  ${line}`);
      }
      attemptNote = e.buildLog || e.message;
      if (e.fatal) fatalStop = e.message;
      if (e.budget && jobRemainingMs() < 90_000) fatalStop = fatalStop || e.message;
      sh("git checkout -q -- src scripts/autowriter/queue.json scripts/autowriter/hero-registry.json && git clean -fdq src");
      usedImages.clear();
      loadHeroRegistry();
      await fillHeroDhashes();
      await indexPublishedImages();
    }
  }
  articleDeadline = 0;
  if (!ok) results.push({ failed: item.id, topic: item.topic, reason: String(attemptNote).slice(0, 300) });
}

const lines = [`## Autowriter run ${TODAY}`, "", "Drafts written with Gemini (primary) or Groq (fallback). **Review and edit before merging.** Nothing here is merged automatically.", "",
  "| Article | Words | In-text internal links | Backlinks added | Verified sources | Provider | Model |", "|---|---|---|---|---|---|---|"];
for (const r of results.filter((x) => !x.failed)) {
  lines.push(`| [${r.a.title}](https://dailyinsightdesk.com${r.url}) (\`${r.file.slice(ROOT.length + 1)}\`) | ${r.wc} | ${r.internal} | ${r.backs.length} | ${r.sources} | ${r.provider} | ${r.model} |`);
}
for (const r of results.filter((x) => x.failed)) lines.push("", `Skipped **${r.topic}** (${r.failed}): ${r.reason.replace(/\n/g, " ")}`);
const imgLines = results.filter((r) => r.images).map((r) => `- ${r.a.title}: ${r.images.join("; ")}`);
if (imgLines.length) lines.push("", "### Images", ...imgLines);
const backs = results.flatMap((r) => (r.backs || []).map((b) => `- ${b.file}: linked “${b.phrase}” → ${r.url}`));
if (backs.length) lines.push("", "### Backlinks inserted in older articles", ...backs);
lines.push("", "Checklist: read for accuracy, confirm no invented specs or prices, check story images, then merge.");
writeFileSync(SUMMARY, lines.join("\n") + "\n");
recordMade(made);
log(`made ${made} article(s)`);
if (COUNT > 0 && made === 0) {
  log("ERROR: 0 articles published in this run; exiting with status 1 so the workflow is not marked successful.");
  process.exitCode = 1;
}
