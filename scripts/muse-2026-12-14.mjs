// Web Story rebuild 2026-12-14 (second correction): decode generated heroes,
// install Pillow, run the story rebuild script. Workflow then builds + commits.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
const dir = path.join(process.cwd(), "scripts/story-fix-heroes");
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".b64.txt"))) {
  const out = path.join(dir, f.replace(/\.b64\.txt$/, ""));
  fs.writeFileSync(out, Buffer.from(fs.readFileSync(path.join(dir, f), "utf8").replace(/\s/g, ""), "base64"));
}
execSync("python3 -m pip install --quiet pillow numpy", { stdio: "inherit" });
execSync("python3 scripts/rebuild-stories.py", { stdio: "inherit" });
console.log("story rebuild done");
