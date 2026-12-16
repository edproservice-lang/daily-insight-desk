// Muse image step, run by .github/workflows/muse-2026-12-14.yml on every
// push to a muse/** branch (sharp is installed there; the connector that
// pushes these text files cannot upload binaries).
//
// Social JPEG guarantee (2026-12-16): Facebook/Instagram posting
// (scripts/social/post-articles.mjs) requires a public JPEG hero
// (guide-<slug>-1600.jpg). The autowriter already writes one, but the
// Muse-produced articles of 2026-12-14..16 only had WebP heroes, so their
// social posts silently failed. This step converts every hero
// guide-*-1600.webp that is missing its .jpg sibling, without touching the
// WebP the site serves. Keep this step in future muse/** image scripts so
// new articles always ship the JPEG too; scripts/check-site.js fails the
// build when a hero JPEG is missing.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const IMG = path.join(root, "src/assets/images");

// Calculator card images (2026-12-16): the connector push is text-only, so
// new tool images travel as base64 in scripts/muse-heroes/tool-*.b64.txt
// and are decoded here into the WebP sizes the cards serve.
const heroesDir = path.join(root, "scripts/muse-heroes");
if (fs.existsSync(heroesDir)) {
  for (const name of fs.readdirSync(heroesDir).sort()) {
    if (!name.startsWith("tool-") || !name.endsWith(".b64.txt")) continue;
    const base = name.replace(/\.b64\.txt$/, "");
    const buf = Buffer.from(fs.readFileSync(path.join(heroesDir, name), "utf8").replace(/\s/g, ""), "base64");
    for (const width of [1600, 800]) {
      const out = path.join(IMG, `${base}-${width}.webp`);
      await sharp(buf).resize(width, Math.round((width * 9) / 16)).webp({ quality: 82 }).toFile(out);
    }
    console.log("tool image:", base);
  }
}

let converted = 0;
for (const name of fs.readdirSync(IMG).sort()) {
  if (!name.startsWith("guide-") || !name.endsWith("-1600.webp")) continue;
  if (name.includes("-mid-")) continue;
  const jpg = path.join(IMG, name.replace(/\.webp$/, ".jpg"));
  if (fs.existsSync(jpg)) continue;
  await sharp(path.join(IMG, name))
    .jpeg({ quality: 84 })
    .toFile(jpg);
  converted += 1;
  console.log("social jpeg:", path.basename(jpg));
}
console.log(`done: ${converted} hero JPEG(s) generated`);
