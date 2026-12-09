# Product article coverage

Standing rule (João, 29 Nov 2026): every catalog product must enter the site with articles, must keep getting new ones, and must never sit without a pipeline.

This is enforced in the repo, not only by habit.

## What “covered” means

For each key in `src/_data/products.js`:

- **Published** = a built guide whose story front matter has `product: <key>` or whose body includes `{% product "<key>" %}`.
- **Queued** = a `todo` item in `scripts/autowriter/queue.json` with that `product`.
- **Pending** items (facts or photos still missing) do not count as queued.
- A product is in good shape when `published + todo >= 1`, and it should stay around `todo >= 3` so the writer does not run dry.

## Coverage check

`node scripts/autowriter/coverage-check.mjs` (also `npm run coverage-check`, and hooked at the end of `npm run build`) prints a table of every catalog product: published count, todo count, last coverage date, and status.

- **Fail (exit 1)** if any product that is not on hold has `published + todo = 0`.
- **Warn, do not fail**, if a product sets `coverageHold: true` in `products.js` (include `coverageHoldReason`). Use a hold only when the official landing page cannot be read or a seller photo cannot be verified, so a cluster would have to invent facts. Ultra Air Cooler is the first held offer: its tracking link returned an empty HTTP 204, so the cluster is not queued yet.
- **Warn, do not fail**, if a non-held product has fewer than about 3 todos. The refill step is supposed to top that up before the writer runs.

The daily autowriter workflow runs the check after refill and before `write.mjs`, so a gap is visible in CI even if a human forgets to add a cluster.

## Auto-refill

`node scripts/autowriter/refill-queue.mjs` (`npm run refill-queue`) runs in `.github/workflows/daily-articles.yml` after `keyword-check.mjs` and before the coverage check.

When a non-held product’s todo count drops below about 3 (`MIN_TODO`), the script:

1. Looks at unused stems in `coverage-seeds.json` and at variations of that product’s existing cluster keywords.
2. Verifies each candidate in Google Autocomplete (US, `hl=en&gl=us`), the same evidence used for buyer-intent clusters.
3. Appends 3 (or enough to reach the minimum) `support` items to the product’s existing cluster, in the same queue format as the researched clusters (`cluster`, `role`, `pillar`, `intent`, `demand.autocomplete`). It does not rewrite keywords that were already researched.
4. If the product has no cluster yet, it starts a `{product}-coverage` cluster, with a pillar first if needed.

Held products are skipped.

## Rotation

Clusters can occupy the writer for many days. To make sure every product still gets a new article every few weeks, refill also **rotates**:

- After every ~9 cluster todos (`ROTATE_EVERY`), at a **cluster boundary** (never in the middle of a cluster, and never in front of an unwritten pillar), it inserts one item for the least-recently-covered product.
- “Least-recently-covered” uses the latest published article date (or latest `done` queue date). Products that already appear in the nearby window are skipped.
- It prefers **moving** a later `todo` support whose pillar is already done (or a loose todo). It will not pull an item backward from an earlier unwritten slot.
- If nothing movable exists, and the product’s own pillar is already done (or it has no upcoming unwritten cluster), it generates one new autocomplete-verified support and marks it `rotation: true`.

The first run after a large seasonal splice often makes no rotation moves, because new clusters are still unwritten and older supports cannot jump ahead of their pillars. Rotation starts to matter once earlier clusters are published.

## Adding a new product

1. Add the offer to `src/_data/products.js` with João’s affiliate link, benefits-only copy from the landing page only, and a seller/producer photo. Add any new tracking host to the allowed list (Eleventy, `check-site.js`, `write.mjs`, `site.js`).
2. Add a buyer-intent cluster to `queue.json` (same format as existing clusters; US Autocomplete evidence; seasonal placement).
3. Add extra long-tail stems for later refills to `coverage-seeds.json`.
4. Run `npm run coverage-check` (and `npm run build`). Do not merge a product with 0 published + 0 todos unless you have set `coverageHold` and explained why the cluster is held.
5. When a held landing page can be read, add the photo and facts, remove the hold, and queue the cluster.

## Seasonal order (US, late 2026)

Mice (in progress) → portable plug-in heaters (Warmmio) → wall-mounted heaters (Heatoor) → mini dehumidifiers (Drydon) → holiday kitchen (rolling sharpeners, cutting boards, chef knives) → winter indoor and pest topics (foaming toilet cleaner, toilet UV light, plug-in pest repellent, cleaning tablets, salt-water spray, garment steamer, window-cleaning robots) → mid-season pet fountains (FounTail) and mini leaf blowers (SEES ProX) → hose rinsing and hose wands (JetStrike, which replaced the paused Jetterix offer on Dec 9, 2026) → cooling without AC (AirCooler) → portable wall air conditioners (BlizzAir) → remaining loose todos.

Ultra Air Cooler stays cataloged and held until the official page can be read.
