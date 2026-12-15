// Muse article images 2026-12-15: decode base64 hero/story images pushed as
// text, derive mid-article and story product images from seller photos, and
// set each story poster from its cover slide. Workflow then builds + commits.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const b64Dir = path.join(root, "scripts/muse-2026-12-15");
for (const f of fs.readdirSync(b64Dir).filter((x) => x.endsWith(".b64.txt"))) {
  const rel = f.replace(/\.b64\.txt$/, "").replace(/__/g, "/");
  const out = path.join(root, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(fs.readFileSync(path.join(b64Dir, f), "utf8").replace(/\s/g, ""), "base64"));
  console.log("decoded", rel);
}

const articles = [
  { slug: "santoku-vs-chef-knife", product: "matsato" },
  { slug: "best-portable-garment-steamer", product: "rowelle" },
  { slug: "best-stainless-steel-pet-fountain", product: "fountail" },
];
for (const { slug, product } of articles) {
  const seller = path.join(root, `src/assets/images/products/${product}.webp`);
  const mid1600 = path.join(root, `src/assets/images/guide-${slug}-mid-1600.webp`);
  const mid800 = path.join(root, `src/assets/images/guide-${slug}-mid-800.webp`);
  await sharp(seller).resize(1600, 900, { fit: "cover" }).webp({ quality: 82 }).toFile(mid1600);
  await sharp(seller).resize(800, 450, { fit: "cover" }).webp({ quality: 82 }).toFile(mid800);
  const p5 = path.join(root, `src/assets/images/stories/${slug}/p5.webp`);
  fs.mkdirSync(path.dirname(p5), { recursive: true });
  await sharp(seller).resize(720, 960, { fit: "cover" }).webp({ quality: 82 }).toFile(p5);
  const p1 = path.join(root, `src/assets/images/stories/${slug}/p1.webp`);
  if (fs.existsSync(p1)) fs.copyFileSync(p1, path.join(root, `src/assets/images/stories/${slug}.webp`));
  console.log("derived mid/p5/poster for", slug);
}
console.log("muse 2026-12-15 images done");
