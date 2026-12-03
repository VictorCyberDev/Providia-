# Organic discovery: release gate and existing-page pilot

Scope: improve existing indexable content and protect canonical discovery. This branch creates no new route, does not submit any pages, and does not change crawler policy, regional eligibility, production data or paid settings.

## Release check

1. Run `node --test tests/verify-sitemap.test.mjs` and the repository typecheck, lint, production build, and relevant Playwright tests.
2. Run `VERIFY_LIMIT=24 VERIFY_CANONICAL_ORIGIN=https://providia.app node scripts/verify-sitemap.mjs https://providia.app` against production, or point the final argument at the owned release preview still configured to publish production canonicals. Use a local preview and omit the origin only for non-release fixtures. Small samples do not verify every page or Google's index.
3. Open the three revised guides at mobile and desktop widths. Confirm the page title/H1, Dec 3 review date, official grading references, and the ungated checks. Confirm the tool routes can be reached without a login. Verify each page and internal target is still 200 and self-canonical after deployment.
4. Verify the index and targeted detail in Search Console. Separate total submitted, index coverage, and submitted/indexed URL Inspection details. Do not request repeated indexing, and do not use the job/livestream Indexing API for scholarships.

## Pilot and acceptance

| Existing canonical | What this branch changes or preserves | Last measured Google Web, Nov 3–30 2026 |
| --- | --- | --- |
| `/guides/nigerian-cgpa-grading-system` | Adds programme-specific cited master’s examples and removes advice to use linear GPA conversion. | 1 click / 100 impressions; exact master’s grading phrase 0 / 8, avg pos. 8.88 |
| `/guides/how-to-spot-scholarship-scams` | Clarifies actual search task and links the public `/check` tool; advises users to remove personal information. | 0 / 19, avg pos. 6.26 |
| `/guides/documents-for-scholarship-applications` | Distinguishes preparation from eligibility and offers the existing free referee request before registration. | 0 / 10, avg pos. 6.4 |

The property recorded 71 clicks from 12,826 Google Web impressions in the same period. Those are search impressions and clicks, not sessions, signups or revenue. Compare the first 28 finalized days after Google recrawls the revised URLs with the previous matched interval; these are low-volume pilot pages, so judge likely effects cautiously and include a similar unchanged guide as a reference. Measure voluntary tool use, then separately verified account creation, a saved award or completed readiness step within seven days, and actual payment/renewal. Never track pasted scholarship reports, transcripts or identity documents in analytics.

Keep separate the Nigeria-applicant hub and a study-in-Nigeria hub only if they meet distinct intent with adequate verified inventory. Keep one authoritative canonical per genuinely distinct page. Official provider links remain ungated. Do not create country/keyword clones or promote stale awards. The TKA 2027 provider detail and directory disagree with Providia’s open display despite the nominal December 20 deadline: require manual evidence and a trusted catalogue-state fix before any promotion, rather than changing only metadata.

## Rollback

Revert the guide commit on the release branch if needed; the existing canonical URLs and their routes are untouched. A failed strict verification blocks release sign-off until URLs, redirects or the public canonical-origin configuration are repaired. Do not silence a failed route by switching to permissive local mode.
