# Admin › Marketing

Page `/admin/marketing`, API `GET /api/admin/marketing?days=7|30|90`. It sits beside **Insights** (traffic, time on site, features, AI growth plan) and does not replace it. No database change is needed: it reads the existing `analytics_events` and `profiles` tables with the service role behind the admin check.

## What it answers

| Question | Where |
| --- | --- |
| How many visits, and what share convert? | Summary |
| What do the numbers suggest doing first? | "What the numbers say" (plain rules, with a minimum sample of 30 visitor-days) |
| Where do people drop off? | Conversion steps: signed up, saved, started an application, tapped upgrade, opened checkout, paid |
| Which countries bring visitors, and which convert? | Visitors by country, plus registered users and Plus by country (from the profile country) |
| Which channel works? | Channels: your tagged links first, then the sending site (Google, WhatsApp, Telegram, X and so on), then direct or the installed app |
| Which post or message worked? | Campaigns (links tagged with `utm_campaign`) |
| Phone or desktop? | Devices |
| Which pages get traffic and which produce conversions? | Most visited pages, and pages where conversions happen |
| Is it growing? | Day by day |

Each table has a CSV download for the marketing work you do elsewhere.

## How to read it

- **Visitor-day**: one anonymous visitor on one day (the same unit as Insights). Providia cannot link a person across days, by design.
- **Converted**: the visitor-day signed up, saved a scholarship, started an application, opened checkout or paid.
- A conversion is credited to the day it happened, with that day's first-seen country, channel and device. Someone who visits on Monday and signs up on Wednesday shows as a visit with no conversion and a sign-up with no source. The page says so; treat rates as a floor.
- Groups under 5 visitor-days (or 5 users) are removed, not merged, and the page says how many were hidden. Totals therefore can be larger than the sum of the rows.
- Admin and API paths are never counted as traffic.

## Getting more from it

Tag every link you share: `?utm_source=whatsapp&utm_campaign=october-roundup`. Without tags, social shares appear as direct traffic and campaigns stay empty.

## Limits

- Reads at most 100,000 events per request (100 pages of 1,000); a larger window is flagged as capped.
- Payments are credited from the `checkout_success` event; revenue amounts are not shown here (see the Control Room billing section for aggregates).
- Country comes from the visit; the registered-users table uses the country each person typed on their profile, so the two can differ.

Tests: `tests/unit/marketing-admin.spec.ts`, `tests/leads-admin.spec.ts`.
