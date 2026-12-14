// Replace generic/repeated Web Story images with topic-matched crops from
// each article's own hero / mid / product photos. Run from anywhere.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name.endsWith(".md") ? [p] : [];
  });
}
const hash = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex").slice(0, 12);
const fileFor = (url) => path.join(SRC, url.replace(/^\//, ""));

// product images/alts from products.js (plain text parse)
const productsText = fs.readFileSync(path.join(SRC, "_data/products.js"), "utf8");
const productImg = {};
for (const m of productsText.matchAll(/\n  (\w+): \{([\s\S]*?)\n  \},/g)) {
  const img = m[2].match(/image: "([^"]+)"/);
  const alt = m[2].match(/alt: "([^"]+)"/);
  if (img) productImg[m[1]] = { image: img[1], alt: alt ? alt[1] : "" };
}

const articles = [];
for (const file of walk(SRC)) {
  const text = fs.readFileSync(file, "utf8");
  if (!text.includes("\nstory:")) continue;
  const get = (re) => (text.match(re) || [])[1] || "";
  const pages = [...text.matchAll(/- id: ([^\n]+)\n      title: ([^\n]+)\n      text: ([^\n]+)\n      image: ([^\n]+)\n      imageWidth: (\d+)\n      imageHeight: (\d+)\n      alt: ([^\n]+)/g)]
    .map((m) => ({ id: m[1], title: m[2], image: m[4], alt: m[7] }));
  const mid = get(/<img src="([^"]+-mid-1600\.webp)"/) || get(/<img src="([^"]+)"/);
  articles.push({
    file, text, pages,
    slug: get(/\n  slug: ([^\n]+)/),
    hero: get(/\nhero: ([^\n]+)/),
    heroAlt: get(/\nheroAlt: ([^\n]+)/),
    product: get(/\n  product: ([^\n]+)/),
    mid,
  });
}

// count image hashes across all story pages
const counts = new Map();
for (const a of articles) for (const p of a.pages) {
  const f = fileFor(p.image);
  if (fs.existsSync(f)) counts.set(hash(f), (counts.get(hash(f)) || 0) + 1);
}
const coverCounts = new Map();
for (const a of articles) {
  const f = fileFor(a.pages[0].image);
  if (fs.existsSync(f)) coverCounts.set(hash(f), (coverCounts.get(hash(f)) || 0) + 1);
}
// generic filler = same picture reused in 5+ story pages anywhere
const generic = new Set([...counts].filter(([, n]) => n >= 2).map(([h]) => h));
console.log("articles", articles.length, "generic hashes", [...generic].map((h) => `${h} x${counts.get(h)}`).join(", "));

async function portraitCrop(srcFile, outFile, seed) {
  const meta = await sharp(srcFile).metadata();
  const targetRatio = 720 / 960;
  let w = meta.width, h = Math.round(w / targetRatio);
  if (h > meta.height) { h = meta.height; w = Math.round(h * targetRatio); }
  // vary focal point/zoom by seed so crops are not byte-identical
  const zoom = 0.82 + (seed % 5) * 0.045; // 0.82..1.0
  const cw = Math.round(w * zoom), ch = Math.round(cw / targetRatio);
  const maxLeft = meta.width - cw, maxTop = meta.height - ch;
  const left = Math.max(0, Math.min(maxLeft, Math.round(maxLeft * ((seed * 37) % 100) / 100)));
  const top = Math.max(0, Math.min(maxTop, Math.round(maxTop * ((seed * 53) % 100) / 100)));
  await sharp(srcFile).extract({ left, top, width: cw, height: Math.min(ch, meta.height - top) })
    .resize(720, 960).webp({ quality: 82 }).toFile(outFile + ".tmp");
  fs.renameSync(outFile + ".tmp", outFile);
}

let replaced = 0, covers = 0;
const report = [];
for (const a of articles) {
  const heroFile = fileFor(a.hero + "-1600.webp");
  const sources = [];
  if (fs.existsSync(heroFile)) sources.push({ file: heroFile, alt: a.heroAlt });
  if (a.mid && fs.existsSync(fileFor(a.mid))) sources.push({ file: fileFor(a.mid), alt: a.heroAlt });
  const prod = productImg[a.product];
  if (prod && fs.existsSync(fileFor(prod.image))) sources.push({ file: fileFor(prod.image), alt: prod.alt });
  if (!sources.length) { report.push(`${a.slug}: NO SOURCE`); continue; }

  let text = a.text, changed = 0;
  for (let i = 0; i < a.pages.length; i++) {
    const p = a.pages[i];
    const f = fileFor(p.image);
    if (!fs.existsSync(f)) continue;
    const h = hash(f);
    const isCover = i === 0;
    const bad = generic.has(h) || (isCover && (coverCounts.get(h) || 0) > 1);
    if (!bad) continue;
    // cover always from hero; inner pages rotate sources
    const src = isCover ? sources[0] : sources[i % sources.length];
    const outUrl = `/assets/images/stories/${a.slug}/p${i + 1}.webp`;
    const outFile = fileFor(outUrl);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    const seed = [...(a.slug + i + p.title)].reduce((s, c) => s + c.charCodeAt(0), 0);
    await portraitCrop(src.file, outFile, seed);
    if (p.image !== outUrl) text = text.replace(`image: ${p.image}`, `image: ${outUrl}`);
    if (src.alt && /illustration/i.test(p.alt)) {
      text = text.replace(`alt: ${p.alt}`, `alt: ${src.alt.replace(/"/g, "'")}`);
    }
    changed++; replaced++; if (isCover) covers++;
  }
  if (changed) { fs.writeFileSync(a.file, text); report.push(`${a.slug}: ${changed} replaced`); }
}
console.log(report.join("\n"));
console.log(`TOTAL replaced=${replaced} covers=${covers}`);

// ---- new articles 2026-12-14: hero/mid/story images ----
async function cropTo(src, out, w, h, seed = 0) {
  const meta = await sharp(src).metadata();
  const ratio = w / h;
  let cw = meta.width, ch = Math.round(cw / ratio);
  if (ch > meta.height) { ch = meta.height; cw = Math.round(ch * ratio); }
  const zoom = 0.85 + (seed % 4) * 0.05;
  cw = Math.round(cw * zoom); ch = Math.round(cw / ratio);
  if (ch > meta.height) { ch = meta.height; cw = Math.round(ch * ratio); }
  const left = Math.max(0, Math.min(meta.width - cw, Math.round((meta.width - cw) * ((seed * 37) % 100) / 100)));
  const top = Math.max(0, Math.min(meta.height - ch, Math.round((meta.height - ch) * ((seed * 53) % 100) / 100)));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sharp(src).extract({ left, top, width: cw, height: ch }).resize(w, h).webp({ quality: 82 }).toFile(out);
}
const IMG = path.join(SRC, "assets/images");
for (const it of [
  { slug: "best-mini-dehumidifier", product: "drydon" },
  { slug: "best-rolling-knife-sharpener", product: "katusharp" },
  { slug: "do-foaming-toilet-bowl-cleaners-work", product: "fuugu" },
]) {
  const b64 = fs.readFileSync(path.join(ROOT, "scripts/muse-heroes", `${it.slug}.b64.txt`), "utf8");
  const heroSrc = path.join(ROOT, "scripts/muse-heroes", `${it.slug}.webp`);
  fs.writeFileSync(heroSrc, Buffer.from(b64.replace(/\s/g, ""), "base64"));
  const base = path.join(IMG, `guide-${it.slug}`);
  await cropTo(heroSrc, `${base}-1600.webp`, 1600, 900, 1);
  await cropTo(heroSrc, `${base}-800.webp`, 800, 450, 1);
  const prodImg = path.join(IMG, "products", `${it.product}.webp`);
  await cropTo(prodImg, `${base}-mid-1600.webp`, 1600, 900, 2);
  await cropTo(prodImg, `${base}-mid-800.webp`, 800, 450, 2);
  const banner = (k) => path.join(IMG, "banners", `${it.product}-${k}.webp`);
  const seq = [heroSrc, prodImg, banner("intro"), heroSrc, banner("mid"), prodImg, heroSrc];
  for (let i = 0; i < 7; i++) {
    const src = fs.existsSync(seq[i]) ? seq[i] : heroSrc;
    await cropTo(src, path.join(IMG, "stories", it.slug, `p${i + 1}.webp`), 720, 960, i + 3);
  }
  fs.rmSync(heroSrc);
  console.log("images", it.slug);
}

// normalize is-keeping story folder, drop stray duplicate poster/folder
{
  const from = path.join(IMG, "stories/is-how-to-keep-mice-out-of-garage-worth-it");
  const to = path.join(IMG, "stories/is-keeping-mice-out-of-your-garage-worth-it");
  if (fs.existsSync(from)) {
    fs.mkdirSync(to, { recursive: true });
    for (const p of ["p1.webp", "p4.webp", "p6.webp", "p7.webp"]) {
      if (fs.existsSync(path.join(from, p))) fs.copyFileSync(path.join(from, p), path.join(to, p));
    }
    fs.rmSync(from, { recursive: true, force: true });
  }
  fs.rmSync(path.join(IMG, "stories/is-how-to-keep-mice-out-of-garage-worth-it.webp"), { force: true });
}

// poster must be one of the story's own slides: sync poster = p1 when mismatched
for (const a of articles) {
  const poster = path.join(IMG, "stories", `${a.slug}.webp`);
  const p1 = fileFor(a.pages[0].image);
  if (!fs.existsSync(p1)) continue;
  const slideHashes = a.pages.map((p) => fileFor(p.image)).filter((f) => fs.existsSync(f)).map((f) => hash(f));
  if (!fs.existsSync(poster) || !slideHashes.includes(hash(poster))) {
    fs.copyFileSync(p1, poster);
    console.log("poster synced", a.slug);
  }
}
console.log("muse-2026-12-14 done");
