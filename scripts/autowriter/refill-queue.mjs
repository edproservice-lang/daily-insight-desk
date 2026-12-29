#!/usr/bin/env node
/**
 * Keeps every catalog product fed with new articles.
 *
 * 1. Auto-refill: when a non-held product has fewer than MIN_TODO (~3) todo
 *    items, append autocomplete-verified long-tail supports to that product's
 *    existing cluster (or a `{product}-coverage` cluster if it has none).
 * 2. Rotation: after every ROTATE_EVERY (~9) cluster todos, at a cluster
 *    boundary, insert one item for the least-recently-covered product so each
 *    offer gets a new article every few weeks. Never inserts in front of a
 *    cluster's unwritten pillar. Prefers moving an existing support whose
 *    pillar is already done; otherwise generates a new verified support.
 *
 * Run automatically in the daily autowriter workflow after keyword-check and
 * before coverage-check / write. Also: `npm run refill-queue`.
 */
import { grammarTitle } from "./grammar-title.mjs";
import {
  MIN_TODO,
  REFILL_BATCH,
  ROTATE_EVERY,
  collectCoverage,
  findClusterMeta,
  keywordTaken,
  loadProducts,
  loadQueue,
  loadSeeds,
  nowCheckedAt,
  pillarIsDone,
  slugify,
  suggestExactOrClose,
  uniqueId,
  writeQueue,
} from "./coverage-lib.mjs";
import { blockedMatch, skipBlockedQueueItems } from "./blocklist.mjs";

function titleCaseTopic(keyword) {
  const s = String(keyword || "").trim();
  if (!s) return s;
  const lower = s.replace(/\s+/g, " ");
  if (/^(how|do|does|are|is|what|when|why|can|should)\b/i.test(lower)) {
    const capped = lower.charAt(0).toUpperCase() + lower.slice(1);
    return /[?]$/.test(capped) ? capped : `${capped}?`;
  }
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function intentFor(keyword) {
  const k = keyword.toLowerCase();
  if (/\bvs\.?\b|versus|compared to| or /.test(k)) return "vs";
  if (/^how to\b|how often|how much/.test(k)) return "how-to";
  if (/\bworth it\b|\bdo they work\b|\bdoes .* work\b|\bare .* worth/.test(k)) return "worth-it";
  if (/^best\b/.test(k)) return "best";
  if (/\bfor (a |the )?(bedroom|bathroom|closet|patio|apartment|garage|rv|office|kitchen)\b/.test(k)) return "fit";
  return "overview";
}

function usedKeywords(queue) {
  return (queue.items || []).map((i) => i.keyword).filter(Boolean);
}

function seedList(productKey, products, queue, seeds) {
  const entry = seeds[productKey] || {};
  const out = [...(entry.stems || [])];
  const name = String(products[productKey]?.name || productKey).toLowerCase();
  const existing = (queue.items || [])
    .filter((i) => i.product === productKey && i.keyword)
    .map((i) => i.keyword);
  for (const kw of existing) {
    // Questions and "best ..." keywords cannot be prefixed again ("is how to keep mice out of garage worth it").
    if (/^(how|is|are|do|does|what|can|where|when|why|should|best)\b/i.test(kw)) continue;
    out.push(`best ${kw}`);
    out.push(`is ${kw} worth it`);
    out.push(`how to choose a ${kw}`);
  }
  out.push(`best ${name}`);
  out.push(`is ${name} worth it`);
  out.push(`how to use a ${name}`);
  return [...new Set(out.map((s) => String(s).trim()).filter(Boolean))];
}

function insertAfterClusterTail(queue, productKey, itemsToAdd) {
  const items = queue.items;
  let last = -1;
  for (let i = 0; i < items.length; i++) {
    if (items[i].product === productKey && items[i].cluster && items[i].status !== "pending") {
      last = i;
    }
  }
  if (last >= 0) {
    items.splice(last + 1, 0, ...itemsToAdd);
    return;
  }
  // Append before pending / after last cluster todo if the product has no cluster yet.
  let pendingAt = items.findIndex((i) => i.status === "pending");
  if (pendingAt < 0) pendingAt = items.length;
  items.splice(pendingAt, 0, ...itemsToAdd);
}

async function buildVerifiedItems(productKey, products, queue, seeds, count) {
  const meta = findClusterMeta(queue, productKey);
  const taken = usedKeywords(queue);
  const added = [];
  const stems = seedList(productKey, products, queue, seeds);
  for (const seed of stems) {
    if (added.length >= count) break;
    const { keyword } = await suggestExactOrClose(seed);
    if (!keyword || keywordTaken(keyword, queue, taken.concat(added.map((a) => a.keyword)))) continue;
    const id = uniqueId(`${productKey}-${slugify(keyword).split("-").slice(0, 4).join("-")}`, queue);
    // Avoid colliding with ids we are about to add.
    queue.items.push({ id, _tmp: true });
    const item = {
      id,
      type: "guide",
      status: "todo",
      silo: meta.silo,
      topic: grammarTitle(titleCaseTopic(keyword)),
      keyword,
      product: productKey,
      cluster: meta.cluster,
      role: meta.pillar && pillarIsDone(queue, meta.pillar) ? "support" : meta.pillar ? "support" : "pillar",
      intent: intentFor(keyword),
      demand: { level: "ok", bing: 0, autocomplete: true, checkedAt: nowCheckedAt() },
      refill: true,
    };
    if (meta.pillar && item.role === "support") item.pillar = meta.pillar;
    if (item.role === "pillar") {
      // If this is the first item of a new coverage cluster, keep it as pillar and remember it.
      meta.pillar = item.id;
    }
    added.push(item);
    taken.push(keyword);
  }
  queue.items = queue.items.filter((i) => !i._tmp);
  return added;
}

async function refill(products, queue, seeds, rows) {
  const notes = [];
  for (const row of rows) {
    if (row.hold) continue;
    if (row.todo >= MIN_TODO) continue;
    const need = Math.max(REFILL_BATCH, MIN_TODO - row.todo);
    const items = await buildVerifiedItems(row.key, products, queue, seeds, need);
    if (!items.length) {
      notes.push(`could not auto-refill ${row.key}: no unused autocomplete-verified keywords found`);
      continue;
    }
    insertAfterClusterTail(queue, row.key, items);
    notes.push(`refilled ${row.key}: added ${items.length} todo(s) (${items.map((i) => i.keyword).join("; ")})`);
  }
  return notes;
}

function lastCoverageDate(row) {
  return row.lastCoverage || "";
}

function upcomingProducts(queue, fromIndex, windowSize) {
  const set = new Set();
  let seen = 0;
  for (let i = fromIndex; i < queue.items.length && seen < windowSize; i++) {
    const it = queue.items[i];
    if (it.status !== "todo") continue;
    if (it.product) set.add(it.product);
    seen += 1;
  }
  return set;
}

function movableSupport(queue, productKey, afterIndex) {
  return (queue.items || []).find((item, idx) => {
    if (idx <= afterIndex) return false;
    if (item.product !== productKey || item.status !== "todo") return false;
    if (item.role === "pillar") return false;
    if (item.rotation) return false;
    const pillarId = item.pillar;
    if (pillarId && !pillarIsDone(queue, pillarId)) return false;
    return true;
  });
}

function clusterBoundaries(queue) {
  // Return indexes of the last todo-or-done clustered item in each run of the same
  // cluster among the remaining todo stream, counting only todos for the cadence.
  const items = queue.items;
  const firstTodo = items.findIndex((i) => i.status === "todo" && i.cluster && !i.rotation);
  if (firstTodo < 0) return [];
  const bounds = [];
  let count = 0;
  let lastCluster = null;
  let lastIdx = -1;
  for (let i = firstTodo; i < items.length; i++) {
    const it = items[i];
    if (it.status === "pending") break;
    if (it.status !== "todo") continue;
    if (!it.cluster) {
      // Reached loose todos — treat the previous cluster tail as a boundary if needed.
      if (lastIdx >= 0) bounds.push({ index: lastIdx, count, cluster: lastCluster });
      break;
    }
    if (it.rotation) {
      lastIdx = i;
      continue;
    }
    if (lastCluster && it.cluster !== lastCluster) {
      bounds.push({ index: lastIdx, count, cluster: lastCluster });
    }
    lastCluster = it.cluster;
    lastIdx = i;
    count += 1;
  }
  if (lastIdx >= 0 && (bounds.length === 0 || bounds.at(-1).index !== lastIdx)) {
    // Do not add a trailing boundary into the loose section more than once.
  }
  return bounds;
}

async function rotate(products, queue, seeds, rows) {
  const notes = [];
  const items = queue.items;
  const bounds = clusterBoundaries(queue);
  let sinceRotation = 0;
  const filled = new Set();

  for (const bound of bounds) {
    // Count non-rotation todos up to and including this boundary's cluster.
    // sinceRotation is the cumulative non-rotation count at this boundary.
    sinceRotation = bound.count;
    const after = items[bound.index + 1];
    if (after && after.rotation && after.status === "todo") {
      // A rotation item is already sitting at this boundary.
      continue;
    }
    // Only insert when at least ROTATE_EVERY cluster todos have elapsed since
    // the start (or since the last rotation we honor). Use modulo on the
    // cumulative count: insert when count is a multiple of ROTATE_EVERY, or
    // the first boundary at which count >= ROTATE_EVERY and no later tighter fit.
    if (sinceRotation < ROTATE_EVERY) continue;
    if (sinceRotation % ROTATE_EVERY > 0 && sinceRotation % ROTATE_EVERY < ROTATE_EVERY / 2) {
      // Wait for a later boundary closer to a multiple, unless this is a large jump.
    }
    const nextMultiple = Math.floor(sinceRotation / ROTATE_EVERY) * ROTATE_EVERY;
    if (filled.has(nextMultiple)) continue;
    if (sinceRotation < nextMultiple) continue;

    const insertAt = bound.index + 1;
    const nearby = upcomingProducts(queue, Math.max(0, bound.index - ROTATE_EVERY), ROTATE_EVERY * 2);
    const justFinished = bound.cluster;
    const nextCluster = after?.cluster || "";
    const justFinishedProduct = items[bound.index]?.product;

    const candidates = rows
      .filter((r) => !r.hold)
      .filter((r) => r.key !== justFinishedProduct)
      .filter((r) => !nearby.has(r.key) || r.published === 0)
      .slice()
      .sort((a, b) => {
        // Never-published products first, then oldest last coverage, then fewest published.
        if (Boolean(a.lastCoverage) !== Boolean(b.lastCoverage)) return a.lastCoverage ? 1 : -1;
        if (a.lastCoverage !== b.lastCoverage) return (a.lastCoverage || "").localeCompare(b.lastCoverage || "");
        return a.published - b.published;
      });

    let chosen = null;
    let moved = null;
    for (const cand of candidates) {
      // Skip products whose only todos belong to a cluster that has not started (pillar still todo)
      // and that already sit later in the file — they will be covered in season.
      const support = movableSupport(queue, cand.key, bound.index);
      if (support) {
        chosen = cand;
        moved = support;
        break;
      }
      // Only generate a new item if the product already has a published article
      // (refresh) or has no upcoming cluster at all.
      const meta = findClusterMeta(queue, cand.key);
      if (meta.pillar && !pillarIsDone(queue, meta.pillar) && cand.todo > 0) continue;
      chosen = cand;
      break;
    }
    if (!chosen) {
      notes.push(`rotation slot after ${justFinished}: no eligible product`);
      filled.add(nextMultiple);
      continue;
    }

    if (moved) {
      const from = items.indexOf(moved);
      if (from < 0 || from === insertAt || from === insertAt - 1) {
        filled.add(nextMultiple);
        continue;
      }
      const [item] = items.splice(from, 1);
      item.rotation = true;
      const dest = items.indexOf(items[bound.index]) + 1;
      items.splice(dest, 0, item);
      notes.push(`rotated ${chosen.key}: moved "${item.keyword || item.id}" after ${justFinished}`);
    } else {
      const generated = await buildVerifiedItems(chosen.key, products, queue, seeds, 1);
      if (!generated.length) {
        notes.push(`rotation slot after ${justFinished}: no verified keyword for ${chosen.key}`);
        filled.add(nextMultiple);
        continue;
      }
      generated[0].rotation = true;
      const dest = items.indexOf(items[bound.index]) + 1;
      items.splice(dest, 0, generated[0]);
      notes.push(`rotated ${chosen.key}: inserted "${generated[0].keyword}" after ${justFinished}`);
    }
    filled.add(nextMultiple);
    void nextCluster;
  }
  return notes;
}

const products = await loadProducts();
const queue = loadQueue();
const seeds = loadSeeds();
const { rows } = collectCoverage(products, queue);

const refillNotes = await refill(products, queue, seeds, rows);
// Recompute rows after refill so rotation sees new todos.
const afterRefill = collectCoverage(products, queue);
const rotateNotes = await rotate(products, queue, seeds, afterRefill.rows);
// Hard block: drop newly generated blocked items and skip blocked todos.
const beforeBlock = queue.items.length;
queue.items = queue.items.filter((it) => {
  if (!it.refill || it.status !== "todo") return true;
  const hit = blockedMatch(it);
  if (hit) console.log("blocklist: dropped new refill item " + it.id + ": blocked term \"" + hit + "\"");
  return !hit;
});
const blockedChanged = skipBlockedQueueItems(queue, console.log, "blocklist") || queue.items.length !== beforeBlock;

if (refillNotes.length || rotateNotes.length || blockedChanged) {
  writeQueue(queue);
}

for (const note of refillNotes) console.log(note);
for (const note of rotateNotes) console.log(note);
if (!refillNotes.length && !rotateNotes.length) {
  console.log("Product coverage refill: no changes needed.");
} else {
  console.log(`Product coverage refill: queue updated (${refillNotes.length} refill note(s), ${rotateNotes.length} rotation note(s)).`);
}
