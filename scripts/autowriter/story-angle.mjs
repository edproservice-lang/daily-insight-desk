// Gives every new Web Story its own short, visual SEO title/description so the
// Story and its long article do not compete for the same Google query.
// The Story keeps its own self-canonical; nothing is noindexed.

const STOP = new Set(["a", "an", "the", "to", "of", "for", "in", "on", "at", "and", "or", "vs", "is", "are", "do", "does", "how", "what", "why", "your", "you", "with", "without", "can", "it", "its", "that", "this", "from", "by", "be"]);
const ACRONYMS = new Set(["ifta", "mc", "eld", "tms", "dot", "fmcsa", "hos", "us", "diy", "rv", "cdl", "llc"]);
const SMALL = new Set(["a", "an", "the", "of", "for", "in", "on", "at", "and", "or", "vs", "to", "with"]);
const LEAD_Q = new Set(["do", "does", "are", "is", "can", "will", "should", "what", "why"]);
const DANGLING = new Set(["a", "an", "the", "of", "for", "in", "on", "at", "and", "or", "vs", "to", "with", "without", "you", "your"]);
const VISUAL_WORD = /(slides?|visual|glance|checklist|swipe|pictures?)/i;

function clean(s) {
  return String(s || "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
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
  // "Are Rolling Knife Sharpeners Good? An Honest Look..." -> "Are Rolling Knife Sharpeners Good?"
  const c = clean(s);
  const m = c.match(/^(.{8,}?[?!])\s+\S/);
  if (m) return m[1];
  return c.split(/\s+[:–—|]\s+|:\s+/)[0];
}

function topicPhrase(headline) {
  // Topic of a headline, keeping natural word order:
  // "How Often Should You Sharpen Kitchen Knives?" -> "Sharpen Kitchen Knives"
  // "How to Keep Mice Out of a Basement" -> "Keep Mice Out of a Basement"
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
  return tidyWords(words).join(" ");
}

function slugPhrase(slug) {
  const words = String(slug || "").split("-").filter(Boolean);
  if (words.length > 3 && LEAD_Q.has(words[0])) words.shift();
  return words
    .map((w, i) => (ACRONYMS.has(w) ? w.toUpperCase() : i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

function capFirst(s) {
  s = clean(s);
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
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

/**
 * Returns { metaTitle, metaDescription } for the story block in front matter.
 * proposed: { title, description } optionally returned by the writing model.
 * Fallback order: the Story's own cover headline (when it already differs from the
 * article title), then a "Quick Visual Guide: <topic>" built from the slug.
 */
export function storyAngle({ slug, articleTitle, articleMetaTitle, coverTitle, cards = [], proposed = {} }) {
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

  let title = clean(proposed.title).replace(/…+$/, "").trim();
  if (!ok(title)) {
    const cover = clean(coverTitle).replace(/[?!.…]+$/, "").trim();
    if (ok(cover)) {
      title = cover;
    } else {
      const core = slugPhrase(slug) || topicPhrase(articleTitle);
      const coreWords = tidyWords(clean(core).split(" ").filter(Boolean));
      const candidates = [];
      // Build progressively shorter core phrases (e.g. 4, 3, 2 words) paired with distinct visual angles
      for (let len = Math.min(coreWords.length, 4); len >= 1; len--) {
        const sub = tidyWords(coreWords.slice(0, len)).join(" ");
        if (!sub) continue;
        candidates.push(
          fitWithTag("Quick Visual Guide: ", sub, "", maxLen),
          fitWithTag("", sub, ": 7-Slide Guide", maxLen),
          fitWithTag("5 Key Facts: ", sub, "", maxLen),
          fitWithTag("", sub, " at a Glance", maxLen),
          fitWithTag("", sub, " in 7 Slides", maxLen),
          fitWithTag("Visual Checklist: ", sub, "", maxLen),
        );
      }
      // Also consider non-cover card titles from the story itself
      for (const c of (cards || []).slice(1, -1)) {
        const ct = clean(typeof c === "string" ? c : c?.title).replace(/[?!.…]+$/, "").trim();
        if (ct) candidates.push(ct, fitWithTag("Quick Guide: ", ct, "", maxLen));
      }
      candidates.push("Quick Visual Guide: 7 Key Takeaways", "7-Slide Visual Checklist");
      title = candidates.find((c) => ok(c)) || shorten(cover) || shorten(core) || "Quick Visual Guide";
      if (title.length > maxLen) title = shorten(title) || "Quick Visual Guide";
    }
  }

  let description = clean(proposed.description);
  if (!description || description.length > 158 || description.length < 70 || !VISUAL_WORD.test(description)) {
    const core = slugPhrase(slug);
    const points = (cards || [])
      .slice(1, -1)
      .map((c) => clean(typeof c === "string" ? c : c?.title).replace(/[?!.]+$/, ""))
      .filter((p) => p && !/read the (full|complete)/i.test(p))
      .slice(0, 3)
      .map((p) => (/^[A-Z][a-z]+\b/.test(p) && !/\b[A-Z]{2,}\b/.test(p) && !/[a-z] [A-Z]/.test(p) ? p.charAt(0).toLowerCase() + p.slice(1) : p));
    description = sentenceCase(`swipe through the quick visual story on ${core}${points.length ? ": " + points.join(", ") : ""}. Then read the full guide.`);
    if (description.length > 158) description = sentenceCase(`swipe through the quick visual story on ${core}. Then read the full guide.`);
    description = clip(description, 158);
  }
  return { metaTitle: title, metaDescription: description };
}
