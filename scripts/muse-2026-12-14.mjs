// Muse 2026-12-24: assemble hero/mid/Web Story images for the new Daily
// article from base64 scene images pushed as text (connector is text-only).
// Keeps the calculator tool-image step and the social JPEG guarantee from
// the main version of this script. Workflow builds + commits the binaries.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";

const root = process.cwd();
const IMG = path.join(root, "src/assets/images");
const HEROES = path.join(root, "scripts/muse-heroes");

const items = [
  { slug: "is-a-stainless-steel-pet-fountain-worth-it", scenes: ["hero", "flow", "pets", "filter", null, "wireless", "final"], productImg: "products/fountail.webp" },
  { slug: "peltier-dehumidifier-vs-compressor", scenes: ["hero", "closet", "rv", "tank", null, "bedroom", "final"], productImg: "products/drydon.webp" },
  { slug: "titanium-cutting-board-vs-wood-vs-plastic", scenes: ["compare", "wood", "plastic", "rinse", null, "hero", "final"], productImg: "products/katori.webp" }
];

function decode(slug, name) {
  const p = path.join(HEROES, `${slug}-${name}.b64.txt`);
  return Buffer.from(fs.readFileSync(p, "utf8").replace(/\s/g, ""), "base64");
}
async function cropTo(src, out, w, h) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sharp(src).resize(w, h, { fit: "cover", position: "centre" }).webp({ quality: 82 }).toFile(out);
}

// Calculator card images (kept from main): tool-*.b64.txt -> tool-*-800/1600.webp
if (fs.existsSync(HEROES)) {
  for (const name of fs.readdirSync(HEROES).sort()) {
    if (!name.startsWith("tool-") || !name.endsWith(".b64.txt")) continue;
    const base = name.replace(/\.b64\.txt$/, "");
    const buf = Buffer.from(fs.readFileSync(path.join(HEROES, name), "utf8").replace(/\s/g, ""), "base64");
    for (const width of [1600, 800]) {
      await sharp(buf).resize(width, Math.round((width * 9) / 16)).webp({ quality: 82 }).toFile(path.join(IMG, `${base}-${width}.webp`));
    }
    console.log("tool image:", base);
  }
}

const registryPath = path.join(root, "scripts/autowriter/hero-registry.json");
const registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));

for (const it of items) {
  // Idempotent re-runs: after a batch is assembled its b64 inputs are
  // removed, so a later muse/** push (e.g. a date-only fix) must skip
  // items whose images already exist instead of failing on decode.
  if (!fs.existsSync(path.join(HEROES, `${it.slug}-hero.b64.txt`))) {
    console.log("skip already assembled:", it.slug);
    continue;
  }
  const heroBuf = decode(it.slug, "hero");
  const base = path.join(IMG, `guide-${it.slug}`);
  await cropTo(heroBuf, `${base}-1600.webp`, 1600, 900);
  await cropTo(heroBuf, `${base}-800.webp`, 800, 450);
  const prodPath = path.join(IMG, it.productImg);
  await cropTo(prodPath, `${base}-mid-1600.webp`, 1600, 900);
  await cropTo(prodPath, `${base}-mid-800.webp`, 800, 450);
  for (let i = 0; i < 7; i++) {
    const src = i === 4 ? prodPath : decode(it.slug, it.scenes[i]);
    await cropTo(src, path.join(IMG, "stories", it.slug, `p${i + 1}.webp`), 720, 960);
  }
  fs.copyFileSync(path.join(IMG, "stories", it.slug, "p1.webp"), path.join(IMG, "stories", `${it.slug}.webp`));
  const file = `src/assets/images/guide-${it.slug}-1600.webp`;
  if (!registry.heroes.some((h) => h.slug === it.slug)) {
    const buf = fs.readFileSync(path.join(root, file));
    registry.heroes.push({ slug: it.slug, file, sha256: crypto.createHash("sha256").update(buf).digest("hex"), dhash: "", sourceUrl: "", sourceId: "", role: "hero" });
  }
  console.log("assembled", it.slug);
}
fs.writeFileSync(registryPath, JSON.stringify(registry, null, 2) + "\n");

// Social JPEG guarantee: guide-<slug>-1600.jpg beside every hero WebP.
let converted = 0;
for (const name of fs.readdirSync(IMG).sort()) {
  if (!name.startsWith("guide-") || !name.endsWith("-1600.webp") || name.includes("-mid-")) continue;
  const jpg = path.join(IMG, name.replace(/\.webp$/, ".jpg"));
  if (fs.existsSync(jpg)) continue;
  await sharp(path.join(IMG, name)).jpeg({ quality: 84 }).toFile(jpg);
  converted += 1;
  console.log("social jpeg:", path.basename(jpg));
}

// Remove only this batch's base64 inputs (tool-*.b64.txt stay for calculators).
for (const it of items) {
  for (const s of it.scenes) {
    if (!s) continue;
    const p = path.join(HEROES, `${it.slug}-${s}.b64.txt`);
    if (fs.existsSync(p)) fs.rmSync(p);
  }
}
console.log(`done: ${converted} hero JPEG(s) generated`);
