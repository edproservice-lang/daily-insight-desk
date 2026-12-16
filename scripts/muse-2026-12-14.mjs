// Muse 2026-12-16: assemble hero/mid/Web Story images for the 3 new Daily
// articles from base64 scene images pushed as text (connector is text-only).
// Workflow then builds + commits the binaries and removes the .b64 inputs.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";

const root = process.cwd();
const IMG = path.join(root, "src/assets/images");
const HEROES = path.join(root, "scripts/muse-heroes");

const items = [
  {
    slug: "how-to-get-onion-smell-out-of-a-cutting-board",
    product: "katori",
    scenes: ["hero", "lemon", "upright", "plastic", null, "titanium", null],
    productImg: "products/katori.webp",
    finalImg: "stories/how-to-get-garlic-smell-out-of-cutting-board/p7.webp",
  },
  {
    slug: "do-uv-toilet-lights-work",
    product: "lidvio",
    scenes: ["hero", "close", "lid", "brush", null, "towels", null],
    productImg: "products/lidvio.webp",
    finalScene: "final",
  },
  {
    slug: "do-thermoelectric-dehumidifiers-work",
    product: "drydon",
    scenes: ["hero", "bath", "nightstand", "rv", null, "hygrometer", null],
    productImg: "products/drydon.webp",
    finalImg: "stories/best-mini-dehumidifier/p7.webp",
  },
];

function decode(slug, name) {
  const p = path.join(HEROES, `${slug}-${name}.b64.txt`);
  return Buffer.from(fs.readFileSync(p, "utf8").replace(/\s/g, ""), "base64");
}

async function cropTo(src, out, w, h) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sharp(src)
    .resize(w, h, { fit: "cover", position: "centre" })
    .webp({ quality: 82 })
    .toFile(out);
}

const registryPath = path.join(root, "scripts/autowriter/hero-registry.json");
const registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));

for (const it of items) {
  const heroBuf = decode(it.slug, "hero");
  const base = path.join(IMG, `guide-${it.slug}`);
  await cropTo(heroBuf, `${base}-1600.webp`, 1600, 900);
  await cropTo(heroBuf, `${base}-800.webp`, 800, 450);
  // mid = seller product photo
  const prodPath = path.join(IMG, it.productImg);
  await cropTo(prodPath, `${base}-mid-1600.webp`, 1600, 900);
  await cropTo(prodPath, `${base}-mid-800.webp`, 800, 450);
  // Web Story: 7 visually different images; p5 = seller photo
  for (let i = 0; i < 7; i++) {
    let src;
    if (i === 4) src = prodPath;
    else if (i === 6) src = it.finalScene ? decode(it.slug, it.finalScene) : path.join(IMG, it.finalImg);
    else src = decode(it.slug, it.scenes[i]);
    await cropTo(src, path.join(IMG, "stories", it.slug, `p${i + 1}.webp`), 720, 960);
  }
  // poster = cover slide
  fs.copyFileSync(
    path.join(IMG, "stories", it.slug, "p1.webp"),
    path.join(IMG, "stories", `${it.slug}.webp`)
  );
  // hero registry
  const file = `src/assets/images/guide-${it.slug}-1600.webp`;
  if (!registry.heroes.some((h) => h.slug === it.slug)) {
    const buf = fs.readFileSync(path.join(root, file));
    registry.heroes.push({
      slug: it.slug,
      file,
      sha256: crypto.createHash("sha256").update(buf).digest("hex"),
      dhash: "",
      sourceUrl: "",
      sourceId: "",
      role: "hero",
    });
  }
  console.log("assembled", it.slug);
}
fs.writeFileSync(registryPath, JSON.stringify(registry, null, 2) + "\n");

// remove base64 inputs so they do not stay in the repo
for (const f of fs.readdirSync(HEROES)) {
  if (f.endsWith(".b64.txt")) fs.rmSync(path.join(HEROES, f));
}
console.log("done");
