// Muse video 2026-12-15: decode base64 video parts pushed as text into
// src/assets/videos/. Workflow then builds + commits the binary.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const partsDir = path.join(root, "scripts/muse-video");
const parts = fs.readdirSync(partsDir).filter((x) => x.endsWith(".b64.txt")).sort();
const b64 = parts.map((f) => fs.readFileSync(path.join(partsDir, f), "utf8")).join("").replace(/\s/g, "");
const out = path.join(root, "src/assets/videos/santoku-vs-chef-knife.mp4");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.from(b64, "base64"));
console.log("decoded video bytes", fs.statSync(out).size);
