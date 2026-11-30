# Social auto-posting

After a new guide is added on `main`, GitHub Actions runs `post-articles.mjs`. It posts to the article author's Facebook Page and Instagram, then to the site page when that is configured. A posted log at `posted-log.json` keeps the job idempotent.

## Author accounts

These GitHub Actions secrets are already set:

- `META_EMMA_PAGE_ID`, `META_EMMA_PAGE_TOKEN`, `META_EMMA_IG_ID`
- `META_NATE_PAGE_ID`, `META_NATE_PAGE_TOKEN`, `META_NATE_IG_ID`

They are Page tokens (they do not expire) for Emma Collins and Nate Brooks. Do not print them.

## Adding the site Facebook Page and Instagram later

When the site’s own Page and professional Instagram exist, generate a new long-lived user token that includes that Page, extend it in the Access Token Debugger, then exchange it for the Page token (`/me/accounts`). Set these three secrets on this repository and leave the author secrets as they are:

- `META_SITE_PAGE_ID`
- `META_SITE_PAGE_TOKEN`
- `META_SITE_IG_ID` (Instagram business account id linked to the Page)

The workflow will start posting each new article to the site Page and Instagram as well. Already-logged author posts are not repeated; a one-off `workflow_dispatch` with the article slug can fill in the site posts for a recent article if needed.

## Manual run

In Actions, run **Post new articles to Facebook and Instagram** and pass one or more slugs, for example `how-to-get-garlic-smell-out-of-cutting-board`.

## Backfill of older guides

Existing guides that were published before auto-posting are queued in `backfill-plan.json`. The **Backfill older articles to Facebook and Instagram** workflow posts them to the author’s Facebook Page and Instagram only (not the site Page), at four varied times per day in America/Fortaleza: 09:17, 12:41, 16:08, and 19:53. The cap is four articles per author per day across dailyinsightdesk.com and dispatchcove.com combined. The plan starts on 1 December 2026. Already-logged test posts are skipped.
