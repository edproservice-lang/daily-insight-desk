// Gives every new Web Story its own short, visual SEO title/description so the
// Story and its long article do not compete for the same Google query.
// The Story keeps its own self-canonical; nothing is noindexed.

const STOP = new Set(["a", "an", "the", "to", "of", "for", "in", "on", "at", "and", "or", "vs", "is", "are", "do", "does", "how", "what", "why", "your", "you", "with", "without", "can", "it", "its", "that", "this", "from", "by", "be"]);
const ACRONYMS = new Set([
  "ifta", "mc", "eld", "tms", "dot", "fmcsa", "hos", "us", "uk", "diy", "rv", "cdl", "llc",
  "ptc", "led", "uv", "uvc", "hepa", "ac", "dc", "usb", "btu", "psi", "gpm", "cfm", "gfci",
  "hvac", "bpa", "nsf", "ul", "etl", "pvc", "abs", "ai", "epa", "fda", "tv", "hd", "wifi",
]);
const SPECIAL_CASE = new Map([["wifi", "Wi-Fi"], ["wi-fi", "Wi-Fi"], ["uv-c", "UV-C"]]);
const SMALL = new Set(["a", "an", "the", "of", "for", "in", "on", "at", "and", "or", "vs", "to", "with"]);
const LEAD_Q = new Set(["do", "does", "are", "is", "can", "will", "should", "what", "why"]);
const DANGLING = new Set(["a", "an", "the", "of", "for", "in", "on", "at", "and", "or", "vs", "to", "with", "without", "you", "your"]);
const VISUAL_WORD = /(slides?|visual|glance|checklist|swipe|pictures?)/i;

function clean(s) {
  return String(s || "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

function buildAcronymMap(sources) {
  const map = new Map(SPECIAL_CASE);
  for (const a of ACRONYMS) {
    if (!map.has(a)) map.set(a, a.toUpperCase());
  }
  for (const src of sources) {
    const text = clean(src);
    if (!text) continue;
    // Preserve any ALL-CAPS acronym (2-6 letters/digits, e.g. PTC, HEPA, GFCI, 240V) from source titles
    for (const m of text.matchAll(/\b([A-Z][A-Z0-9]{1,5})\b/g)) {
      map.set(m[1].toLowerCase(), m[1]);
    }
    // Preserve hyphenated mixed acronyms like Wi-Fi, UV-C, Plug-In
    for (const m of text.matchAll(/\b([A-Z]{2,4}-[A-Z0-9]{1,3})\b/g)) {
      map.set(m[1].toLowerCase(), m[1]);
    }
  }
  return map;
}

function applyAcronyms(text, acrMap) {
  return clean(text).replace(/\b([A-Za-z][A-Za-z0-9-]*)\b/g, (word) => {
    const hit = acrMap.get(word.toLowerCase());
    return hit || word;
  });
}

export function titleTokens(s) {
  return new Set(
    clean(s)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w && !STOP.has(w))
      .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)),
  );
}

export function titleSimilarity(a, b) {
  const A = titleTokens(a), B = titleTokens(b);
  if (!A.size || !B.size) return 0;
  let i = 0;
  for (const w of A) if (B.has(w)) i++;
  return i / (A.size + B.size - i);
}

function tidyWords(arr) {
  while (arr.length > 2 && DANGLING.has(arr[arr.length - 1].toLowerCase().replace(/[,;:]+$/, ""))) arr.pop();
  return arr;
}

function mainClause(s) {
  const c = clean(s);
  const m = c.match(/^(.{8,}?[?!])\s+\S/);
  if (m) return m[1];
  return c.split(/\s+[:–—|]\s+|:\s+/)[0];
}

function topicPhrase(headline, acrMap) {
  let words = mainClause(headline).replace(/[?!.]+$/, "").replace(/[,;:]+$/, "").split(" ").filter(Boolean);
  const lower = words.map((w) => w.toLowerCase());
  const aux = new Set(["do", "does", "did", "should", "can", "could", "will", "would", "is", "are"]);
  if (["how", "what", "why", "when", "where"].includes(lower[0])) {
    let cut = -1;
    for (let i = 1; i < words.length - 1; i++) {
      if (aux.has(lower[i]) && ["you", "i", "we", "they", "one"].includes(lower[i + 1])) { cut = i + 2; break; }
    }
    if (cut < 0 && lower[0] === "how" && ["to", "often", "long", "much", "many"].includes(lower[1])) cut = lower[1] === "to" ? 2 : 0;
    if (cut > 0) words = words.slice(cut);
  } else if (LEAD_Q.has(lower[0]) && words.length > 3) {
    words = words.slice(1);
  }
  return applyAcronyms(tidyWords(words).join(" "), acrMap);
}

function slugPhrase(slug, acrMap) {
  const words = String(slug || "").split("-").filter(Boolean);
  if (words.length > 3 && LEAD_Q.has(words[0])) words.shift();
  const joined = words
    .map((w, i) => {
      const hit = acrMap.get(w.toLowerCase());
      if (hit) return hit;
      if (i > 0 && SMALL.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
  return applyAcronyms(joined, acrMap);
}

function fitWithTag(prefix, core, suffix, max = 48) {
  const words = tidyWords(clean(core).split(" ").filter(Boolean));
  while (words.length) {
    const c = clean(`${prefix}${words.join(" ")}${suffix}`);
    if (c.length <= max) return c;
    words.pop();
    tidyWords(words);
  }
  return "";
}

function clip(s, max) {
  s = clean(s);
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1);
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.5 ? cut.slice(0, sp) : s.slice(0, max)).replace(/[\s,:;\-–|]+$/, "");
}

function sentenceCase(s) {
  s = clean(s);
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function stableHash(s) {
  let h = 0;
  for (const ch of String(s || "")) h = ((h * 31) + ch.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * Returns { metaTitle, metaDescription } for the story block in front matter.
 * proposed: { title, description } optionally returned by the writing model.
 * Fallback order: cover headline -> punchy story card angle -> intent-matched
 * angle built from the article's own topic, preserving acronyms cleanly.
 */
export function storyAngle({ slug, articleTitle, articleMetaTitle, coverTitle, cards = [], proposed = {} }) {
  const cardTexts = (cards || []).map((c) => clean(typeof c === "string" ? c : c?.title));
  const acrMap = buildAcronymMap([articleTitle, articleMetaTitle, coverTitle, proposed.title, ...cardTexts]);
  const articleTitles = [articleTitle, articleMetaTitle].filter(Boolean);
  const similarToArticle = (t) => Math.max(0, ...articleTitles.map((a) => titleSimilarity(t, a)));
  // Hard rule (João, 17/12/2026): the Story title must be clearly shorter than the article title.
  const articleLen = clean(articleTitle).length;
  const maxLen = Math.max(12, Math.min(48, articleLen > 17 ? articleLen - 5 : 48));
  const ok = (t) => t && t.length >= 12 && t.length <= maxLen && similarToArticle(t) < 0.6;
  const shorten = (t) => {
    const words = tidyWords(clean(t).replace(/[?!.]+$/, "").split(" ").filter(Boolean));
    while (words.length > 1 && words.join(" ").length > maxLen) { words.pop(); tidyWords(words); }
    return words.join(" ");
  };

  let title = applyAcronyms(clean(proposed.title).replace(/…+$/, "").trim(), acrMap);
  if (!ok(title)) {
    const cover = applyAcronyms(clean(coverTitle).replace(/[?!.…]+$/, "").trim(), acrMap);
    if (ok(cover)) {
      title = cover;
    } else {
      const core = topicPhrase(articleTitle, acrMap) || slugPhrase(slug, acrMap);
      const coreWords = tidyWords(clean(core).split(" ").filter(Boolean));
      const shortSubject = tidyWords(coreWords.slice(0, Math.min(2, coreWords.length))).join(" ");
      const midCards = cardTexts
        .slice(1, -1)
        .map((ct) => applyAcronyms(ct.replace(/[?!.…]+$/, "").trim(), acrMap))
        .filter((ct) => ct && !/read the (full|complete)/i.test(ct));

      const candidates = [];
      // 1. Prefer the story's own non-cover card angles (drawn directly from the article's content)
      for (const ct of midCards) {
        candidates.push(ct);
        if (shortSubject && !ct.toLowerCase().includes(shortSubject.toLowerCase())) {
          candidates.push(fitWithTag(`${shortSubject}: `, ct, "", maxLen));
        }
      }

      // 2. Intent-specific catchy angles (no generic repeated "Quick Visual Guide:" prefix)
      const lowerTitle = clean(articleTitle).toLowerCase();
      const templates = [];
      if (/designed to do|how .* works?|what .* does|explained/.test(lowerTitle)) {
        templates.push(
          (s) => fitWithTag("Inside ", s, ": How It Works", maxLen),
          (s) => fitWithTag("", s, ": How They Work", maxLen),
          (s) => fitWithTag("", s, ": What Matters Most", maxLen),
        );
      } else if (/worth it|best |choose|vs\b|buying|compare/.test(lowerTitle)) {
        templates.push(
          (s) => fitWithTag("Before You Buy: ", s, "", maxLen),
          (s) => fitWithTag("Picking the Right ", s, "", maxLen),
          (s) => fitWithTag("", s, ": Buyer Checklist", maxLen),
        );
      } else if (/how to |clean|remove|fix|keep |prevent|store/.test(lowerTitle)) {
        templates.push(
          (s) => fitWithTag("", s, " Made Simple", maxLen),
          (s) => fitWithTag("Smart ", s, " Steps", maxLen),
          (s) => fitWithTag("", s, ": Step-by-Step", maxLen),
        );
      }
      const varied = [
        (s) => fitWithTag("", s, ": Key Facts First", maxLen),
        (s) => fitWithTag("What to Know: ", s, "", maxLen),
        (s) => fitWithTag("", s, " Breakdown", maxLen),
        (s) => fitWithTag("Smart ", s, " Basics", maxLen),
        (s) => fitWithTag("", s, " at a Glance", maxLen),
      ];
      const offset = stableHash(slug || articleTitle) % varied.length;
      const ordered = [...templates, ...varied.slice(offset), ...varied.slice(0, offset)];

      for (let len = Math.min(coreWords.length, 3); len >= 1; len--) {
        const sub = tidyWords(coreWords.slice(0, len)).join(" ");
        if (!sub) continue;
        for (const fn of ordered) {
          const c = applyAcronyms(fn(sub), acrMap);
          if (c) candidates.push(c);
        }
      }

      title = candidates.find((c) => ok(c)) || shorten(cover) || shorten(core) || "7-Slide Visual Breakdown";
      if (title.length > maxLen) title = shorten(title) || "Visual Breakdown";
      title = applyAcronyms(title, acrMap);
    }
  }

  let description = applyAcronyms(clean(proposed.description), acrMap);
  if (!description || description.length > 158 || description.length < 70 || !VISUAL_WORD.test(description)) {
    const core = slugPhrase(slug, acrMap);
    const points = cardTexts
      .slice(1, -1)
      .map((c) => applyAcronyms(c.replace(/[?!.]+$/, ""), acrMap))
      .filter((p) => p && !/read the (full|complete)/i.test(p))
      .slice(0, 3)
      .map((p) => (/^[A-Z][a-z]+\b/.test(p) && !/\b[A-Z]{2,}\b/.test(p) && !/[a-z] [A-Z]/.test(p) ? p.charAt(0).toLowerCase() + p.slice(1) : p));
    description = sentenceCase(`swipe through the quick visual story on ${core}${points.length ? ": " + points.join(", ") : ""}. Then read the full guide.`);
    if (description.length > 158) description = sentenceCase(`swipe through the quick visual story on ${core}. Then read the full guide.`);
    description = applyAcronyms(clip(description, 158), acrMap);
  }
  return { metaTitle: title, metaDescription: description };
}
