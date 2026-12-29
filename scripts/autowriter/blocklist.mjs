// Hard block: topics/keywords/offers listed in blocklist.json are never written or queued.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FILE = join(import.meta.dirname, "blocklist.json");
const cfg = JSON.parse(readFileSync(FILE, "utf8"));
const TERMS = (cfg.terms || []).map((t) => String(t).toLowerCase()).filter(Boolean);
const PRODUCTS = new Set((cfg.products || []).map((p) => String(p).toLowerCase()));

export const BLOCK_RULE =
  "OWNER RULE: never write about or promote pest-control or repellent products, including ultrasonic pest repellers (PestPulse) and mouse/rodent repellent pouches (RepelNest). Do not recommend, link, or feature ultrasonic or plug-in electronic pest repellers or repellent pouches.";

/** Returns the matching block term, or "" when the item is allowed. */
export function blockedMatch(item) {
  if (!item || typeof item !== "object") return "";
  const product = String(item.product || "").toLowerCase();
  if (product && PRODUCTS.has(product)) return "product " + product;
  const hay = [item.id, item.topic, item.keyword, item.slug, item.cluster, item.product, item.title, item.url]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return TERMS.find((t) => hay.includes(t)) || "";
}

/** Marks blocked todo/pending queue items as 'skipped'. Returns true if the queue changed. */
export function skipBlockedQueueItems(queue, log = console.log, label = "blocklist") {
  let changed = false;
  for (const item of queue.items || []) {
    if (item.status !== "todo" && item.status !== "pending") continue;
    const hit = blockedMatch(item);
    if (!hit) continue;
    log(label + ": skip " + item.id + " (" + item.status + " -> skipped): blocked term \"" + hit + "\"");
    item.status = "skipped";
    item.skippedReason = "blocked: " + hit;
    changed = true;
  }
  return changed;
}

export function writeQueueFile(path, queue) {
  const lines = queue.items.map((x) => "    " + JSON.stringify(x)).join(",\n");
  writeFileSync(path, "{\n  \"_readme\": " + JSON.stringify(queue._readme) + ",\n  \"items\": [\n" + lines + "\n  ]\n}\n");
}
