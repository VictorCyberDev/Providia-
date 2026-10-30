# Growth operating system: what exists, how it works, what is not done

Last updated 2026-10-30. Everything below is in production unless marked **not built** or **needs the owner**.

## Commercial truth (Plus access is not payment)
`src/domain/commercial/entitlement.ts` derives, from `profiles` (plan, plus_until, plus_source, paid_until) and `payments`, the access plan, why the person has it, and whether verified money exists. Sources: verified payment, trial, admin grant, referral/ambassador/creator reward, promotion, institution sponsored, legacy unknown. Only a successful, unrefunded payment makes someone personally paid. A "real active payer" is access that is currently running, sourced from a verified payment. Migration 0117 widens the allowed `plus_source` values. No separate entitlement ledger table was added: the existing columns plus payments carry the truth, and a new table would only duplicate them.

## Admin control plane
One shell (`AdminShell`) grouped as Command, Growth, People, Partnerships, Revenue, Distribution, Operations.

| Page | What it does |
|---|---|
| `/admin` | Overview with Morning brief, Plus access vs Real active payers (both link to the people), where signups come from |
| `/admin/actions` | Action queue: decisions waiting, deep links, done/snooze/dismiss, audited |
| `/admin/users`, `/admin/users/[id]` | People with filters in the URL; the person page (identity, acquisition, commercial truth, activity, referrals, timeline) |
| `/admin/growth/markets`, `/[country]` | Country rows, score and recommendations, the users behind each number; unknown country is its own row and is not scored |
| `/admin/growth/campuses` | Institutions from declared profile data only |
| `/admin/growth/prospects`, `/[id]` | Lead pipeline and dossier: approve, edit, send/prepare, research more, snooze, reject, suppress, notes, history |
| `/admin/engagement/lifecycle` | Segment counts (nothing is sent from here) |
| `/admin/people/ambassadors`, `/[id]` | Applications and approval; read-only "view as" (no impersonation, GET only, audited) |
| `/admin/people/creators` | Creator records, status, commission rate, signups and paid referrals by code |
| `/admin/revenue/plus` | Upgrade surfaces compared by verified payments |
| `/admin/revenue/sponsored` | Organisation, deal, seats, assignment |
| `/admin/revenue/commissions` | Ledger; approve and mark paid |
| `/admin/distribution/viral` | Passport funnel |
| `/admin/operations/jobs` | Last run, last success, duration, results; run the growth worker now (bounded) |

All admin APIs are `adminOnly` (confirmed admin email, same-origin guard on mutations). Sensitive actions write to `admin_audit`.

## Attribution
`signup_attribution` (migration 0115, service-role only) stores first and last touch per new account: utm source/medium/campaign, referral code, external referrer host, landing path. Query strings and full referrer URLs are never stored. A direct visit records nothing. `TouchCapture` keeps the touch in the browser and posts it once after sign-in to `/api/attribution/claim`, which accepts accounts under 7 days old only and never back-fills. `signup_country_signal` (0116) holds an approximate country from the request edge and is kept separate from the declared country. Accounts created before 2026-10-30 have no row: unknown.

## Growth intelligence worker
`src/lib/growth-os/worker.ts`. Missions: organization, campus, ambassador, creator, institutional buyer; market priority is computed from our own numbers. The model client (`llm.ts`) uses the Groq key the app already has (`GROQ_API_KEY`, model `openai/gpt-oss-20b`, the same one the collector uses, override with `GROWTH_GROQ_MODEL`). xAI is not used. Output is validated (`domain/growth/prospect.ts`), then **grounded** (`ground.ts`): at least one https source must load, mention the prospect, and any contact must appear on that page, otherwise the prospect or contact is dropped. Private addresses are refused. Quotas: 12 prospects, 3 per mission, 6 model calls per daily run; 6/2/4 for a manual run. Existing, rejected and suppressed prospects are never reopened. The worker never sends anything. First outreach needs your approval on the prospect page; live sending also needs `PARTNER_OUTREACH_SEND=1`, otherwise the message is shown for sending by hand.

Schedule: `.github/workflows/growth-intelligence.yml`, 05:30 UTC (06:30 Africa/Lagos), calls `POST /api/cron/intelligence` with `CRON_SECRET`. **Needs the owner:** set repository secrets `CRON_SECRET` (same value as in Vercel) and `APP_URL` (`https://providia.app`), (the existing `GROQ_API_KEY` in Vercel is used as is).

## Plus conversion
`UpgradeNudge` shows a one-sentence offer to a signed-in Free user after they have seen the value: Home (several matches) and Career (gaps). Events (`upgrade_impression`, `upgrade_clicked`, `checkout_started`) go to `plus_surface_events`; `payment_verified` is written only by the payment path, attributed to the surface last clicked within 7 days. Compare in Revenue › Plus surfaces.

## Opportunity Passport
`/app/passport` previews exactly what becomes public, then creates `/p/<slug>`: counts only and an optional first name. Views and CTA clicks are counted; the CTA goes to signup tagged `utm_campaign=opportunity_passport`. The numbers are computed in the browser from the user's own profile and re-validated and bounded by the server (self-reported, labelled as generated by Providia).

## Sponsored Plus, commissions, creators
Sponsored seats give Plus access with source "sponsored"; the person is not personally paid. Commission rows are created only for verified, unrefunded payments, once per (partner, payment), at a rate set per creator (ambassadors earn only if `AMBASSADOR_COMMISSION_BPS` is set; there is no default). A refund reverses the row; commission already paid raises a high-priority clawback action.

## Commissioning checklist (needs an admin session)
1. Admin › Operations › Jobs › Run now. Confirm a row in Recent runs; with a model key, prospects appear in Prospects and the Action queue.
2. Open one prospect; try Edit, Approve, Prepare to send (live sending off), Snooze, Reject, Suppress.
3. Create a passport at /app/passport; open the link signed out; check Viral assets.
4. Visit `/?utm_source=providia_qa&utm_medium=commissioning&utm_campaign=growth_os_acceptance`, sign up a test account, open it in People › person: first and last touch should show.

## Global pricing engine
- **Price book:** table `price_book` (migration 0118), read by `src/lib/pricing/server.ts` and resolved by the pure engine `src/domain/pricing/pricing.ts`. Fields: plan, market (`*` or country), currency, monthly amount in minor units, annual discount, provider, billing mode, enabled, effective dates, price version, experiment, note. Rows are never edited in place; Admin › Revenue › Pricing adds a new version and enables or disables rows (audited).
- **Market detection** (conservative, never browser locale or timezone): explicit selection → billing country → declared profile country → signup country signal → trusted edge country → none. The visitor can correct the market (cookie); that changes only which configured row is quoted.
- **Quote:** the server picks a market-specific row, else the currency's global row, else the fallback currency (naira). A currency is offered only if the row is enabled AND the provider is configured for it (`PAYSTACK_CURRENCIES`). Otherwise the quote is in the fallback currency with `fallback: { wantedCurrency, reason }` and the UI says so neutrally.
- **Checkout:** `/api/pay/start` re-quotes on the server, refuses a stale price version or changed currency (409, nothing charged), and records amount, currency, price version and market on the payment row (`amount_minor`, `price_version`, `commercial_market`). `amount_kobo` stays (equal to `amount_minor`) so existing payment functions work. Paystack verification now requires the transaction currency to equal the quoted currency and be one the account is configured for.
- **Providers:** `src/lib/payments/provider.ts` defines the provider interface, Paystack's configured currencies, and routing by currency. Only Paystack exists.
- **Receipts and pricing pages** show the verified currency and amount through `Intl`; the Terms say the price is the one shown on the Pricing page and at checkout.
- **Tracking:** `price_view`, upgrade clicks, checkout and verified payment carry market, currency and price version (`plus_surface_events`); Admin › Pricing shows verified revenue by currency, market and version, and the funnel by currency.
- **Today's state:** only naira is enabled. USD, GBP, EUR, CAD, AUD, INR, GHS, KES and ZAR rows exist as **disabled proposals** (naira base converted at the stored 2026-10-26 rate and rounded to a price point). **Owner action:** enable each currency in the Paystack dashboard (Paystack decides which it grants), add it to `PAYSTACK_CURRENCIES` in Vercel, then enable the row in Admin › Pricing. Until then every market is charged in naira and told so.
- **Plus is a one-off term purchase, not a subscription** (Terms v1.2: no automatic renewal). Recurring billing is not built; migration 0036 stays held back. The price book has a `billing_mode` field ready for it.

## Free/Plus policy
`src/domain/commercial/features.ts` is the single table of features, Free and Plus limits, reset periods and upgrade surfaces. Entries marked `enforced: true` mirror limits the product already applies; the others are intended policy and are **not yet metered by this table** (no user is promised anything from them).

## Real web discovery
The worker no longer asks the model for prospects. `src/lib/growth-os/discovery.ts`: queries come from our own market priorities → a search provider returns real URLs (Brave Search if `BRAVE_SEARCH_API_KEY` is set, otherwise Groq's `browser_search` tool, already used by the collector) → we fetch the pages ourselves (https, public addresses) → the model extracts prospects from that fetched text → every cited source must be one of those pages → validation → grounding → human review. Each run records discovery provider, reasoning provider and model, candidates, pages fetched, grounded and saved counts, and duration (Admin › Jobs).

## MCP
Public, read-only, stateless endpoint `https://providia.app/api/mcp` (`src/lib/mcp/server.ts`). Speaks the current revision (2026-07-28: no sessions, headers must match the body, `-32020` on mismatch) and the earlier ones that ChatGPT and Claude connectors use today (initialize, tools/list, tools/call; no session id). Tools: `search` and `fetch` (the convention ChatGPT connectors expect), `search_opportunities`, `get_opportunity`, `find_deadlines`, `check_eligibility` (compares listed rules only), `get_provenance`. Only tool name, success and a coarse platform label are logged (`mcp_events`, migration 0119). **Not built:** authenticated tools (saving, watches, readiness, learning progress) because they need an OAuth layer. **Owner actions:** add `https://providia.app/api/mcp` as a custom connector in Claude (Settings › Connectors) and in ChatGPT (Settings › Connectors › Create); directory listings are separate submissions.

## Experiment cron
The daily 05:25 UTC experiments sweep occasionally got `PGRST303 JWT issued at future`. `retryClockSkew` (`src/lib/resilience/retry.ts`) now retries up to twice after a short pause for every growth and experiments database call. The cause is a clock difference inside Supabase; this is mitigation, and the next daily run will show whether it is enough.

## Not built / not done
- Wiring `features.ts` into every enforcement point (it is the policy table; enforcement code still has its own constants).
- Referral reward configuration beyond the existing activation-based reward logic; a "Reward Plus" label for existing referral Plus is correct (source `referral`), but thresholds were not changed.
- Email/lifecycle sending: segments exist, messages are not queued or sent.
- Creator and ambassador self-service dashboards for creators (creators have admin records and ledger only).
- Single-use signed ambassador invitation tokens (the invite is an email to apply).
- Weekly commercial review, pricing experiments, hosted Learn→Career acceptance run, the 200-course live acceptance, recurring billing (migration 0036 stays held back).
- No prospect, creator or partner has been contacted; no commissioning run has happened yet.
