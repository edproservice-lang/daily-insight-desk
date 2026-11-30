# Social auto-posting

After a new guide is added on `main`, GitHub Actions runs `post-articles.mjs`. It posts to the article author's Facebook Page and Instagram, then to the Daily Insight Desk Facebook Page and Instagram. A posted log at `posted-log.json` keeps the job idempotent.

## Accounts

These GitHub Actions secrets are set:

- `META_EMMA_PAGE_ID`, `META_EMMA_PAGE_TOKEN`, `META_EMMA_IG_ID`
- `META_NATE_PAGE_ID`, `META_NATE_PAGE_TOKEN`, `META_NATE_IG_ID`
- `META_SITE_PAGE_ID`, `META_SITE_PAGE_TOKEN`, `META_SITE_IG_ID`

They are Page tokens (they do not expire). Do not print them.

## Manual run

In Actions, run **Post new articles to Facebook and Instagram** and pass one or more slugs, for example `how-to-get-garlic-smell-out-of-cutting-board`.

## Backfill of older guides

Existing guides that were published before auto-posting are queued in `backfill-plan.json`. The **Backfill older articles to Facebook and Instagram** workflow posts each Daily article to the author’s Facebook Page and Instagram and to the Daily Insight Desk Page and Instagram, at four varied times per day in America/Fortaleza: 09:17, 12:41, 16:08, and 19:53. The cap is four articles per author per day across dailyinsightdesk.com and dispatchcove.com combined, and four posts per day on the site account. The plan starts on 1 December 2026 and ends on 8 December 2026. Already-logged test posts are skipped.
