#!/usr/bin/env node
/**
 * Lists every catalog product with published and queued article counts.
 * Fails (exit 1) when a product that is not on coverage hold has 0 published
 * articles and 0 todo items. Held products (coverageHold in products.js)
 * warn instead of failing. Also warns when a non-held product has fewer
 * than MIN_TODO queued items — refill-queue.mjs is meant to top those up.
 *
 * Used by `npm run build` and by the daily autowriter workflow.
 */
import {
  MIN_TODO,
  collectCoverage,
  formatCoverageTable,
  loadProducts,
  loadQueue,
} from "./coverage-lib.mjs";

const products = await loadProducts();
const queue = loadQueue();
const { rows } = collectCoverage(products, queue);

console.log("Product article coverage\n");
console.log(formatCoverageTable(rows));

const missing = rows.filter((r) => !r.hold && r.total === 0);
const heldEmpty = rows.filter((r) => r.hold && r.total === 0);
const lowTodo = rows.filter((r) => !r.hold && r.total > 0 && r.todo < MIN_TODO);

for (const row of heldEmpty) {
  console.log(
    `\nCoverage warning: ${row.key} is on coverage hold with 0 published articles and 0 todos. ${row.holdReason || "Add a cluster after the landing page can be read."}`,
  );
}
for (const row of rows.filter((r) => r.hold && r.total > 0)) {
  console.log(`\nCoverage note: ${row.key} is on coverage hold (${row.holdReason || "held"}).`);
}
for (const row of lowTodo) {
  console.log(
    `\nCoverage warning: ${row.key} has only ${row.todo} todo item(s) (min ${MIN_TODO}). Run scripts/autowriter/refill-queue.mjs to add autocomplete-verified long-tails.`,
  );
}

if (missing.length) {
  console.error(
    `\nCoverage check failed: ${missing.length} product(s) have no published articles and no queued todos: ${missing.map((r) => r.key).join(", ")}. Every catalog product must keep a pipeline of articles.`,
  );
  process.exit(1);
}

console.log("\nCoverage check passed.");
