# Providia Autonomous Growth OS — Integration and Acceptance Plan
Date: 2026-11-06 | Project: Supabase lspjcibznfeqvwoqpquz | Production: providia.app
Status: **Integration blueprint; NOT commissioned.** Does not authorize uncontrolled mail, social botting, unsafe deployments, paywall changes or misleading metrics.

## 2026-11-06 production commissioning log (subsequent to initial research)
- Restored missing `authority-distribute` in Supabase Cron (job 20) using the existing `private.call_collector('authority/distribute')` and the original 15-minute cadence. Verified `cron.job.active=true` and an independently scheduled cron execution on 2026-11-06 15:15 UTC.
- Manually triggered one bounded worker batch and verified 20 persisted outcomes (15 web adapter `sent`, 3 third-party exports, 2 correctly dead-lettered retired content). Subsequently automated cron produced another bounded batch: at 15:18 UTC total state was 28 web adapter `sent`, 9 `exported` (not sent), 3 `dead_letter`, 72 scheduled.
- Applied production migration `growth_recovery_stage_monotonic_20261106`, verified ambassador qualified count recovered to 1/1, and the four other gates are still pending.
- Applied migration `authority_schedule_growth_funnel_truth_20261106`: `public.growth_funnel_truth_snapshot()` is production-read-only, service_role-only, returning aggregate registrations, saved/application/vault state counts, verified payments, attribution, queue outcomes, and NULL exact D1/D7 rates. Verified returned JSON and ACL with `tests/sql/growth-funnel-truth.sql`.
- Updated the existing Daily and Hourly ChatGPT automations to consume the authoritative aggregate snapshot; no new competing scheduled ChatGPT task was created.
- **Known evidence boundary:** Web adapter `sent` currently means the content version is marked `published` in the database; independent public HTTP GET has not been confirmed because network/browser tools were unavailable. Social and WhatsApp adapters are export-only. Six digest consents are on, 230 off; consent protections remain.
- **Remaining engineering work:** user-linked retention requires a privacy-reviewed opt-in measurement flow; existing `signup_attribution` currently has zero rows and requires a real campaign-sourced signup for acceptance. Any direct prospect mail remains disabled because `PARTNER_OUTREACH_SEND` is absent and sender commissioning is incomplete. No Vercel deployment was made.
- Production schema modifications are recorded already; the draft PR contains their source and regression tests for alignment. Reconcile migration history to avoid replaying them.

## Why the existing automation is not delivering
Production observed on 2026-11-06: 245 registrations; 1 verified payment; 18 growth prospects; 112 `growth_distribution_jobs` with status=scheduled and attempts=0; 0 `growth_distribution_results`; 60 `growth_engine_registry` rows and 0 `growth_engine_observations`; 0 `growth_tool_runs`; 0 `growth_attribution_touches`; 0 `referral_attributions`. All `product_journey_events` lack user IDs. These values are snapshots, not ongoing immutable facts.
- Existing daily 08:00 WAT automation: 1/5 objectives verified on Nov 6; hourly recovery at 15:05 WAT: 0/5 verified due to progress-stage regression and other blockers.
- A qualified ambassador moved from `ready_for_review` to `approved_to_contact`, causing the ledger to forget qualified research. This is a monotonicity bug; later legitimate stages must preserve qualification while `sent` must only mean provider-accepted delivery.
- The master `profiles.country` is empty for 245 profiles but 217/236 `user_state.state.profile.country` are populated. Do not assume there is no personalization; reconcile safely with provenance, consent, and identity boundaries.
- Product `src/components/opportunity/useMatch.ts` and `src/components/retention/LifecycleBoot.tsx` depend on static opportunity data (generated 2026-10-26), while public catalogue uses runtime source. Establish one verified, current opportunity source and measured freshness.
- Email prospect `/api/admin/prospects/[id]` requires human approval, a verified reachable address, `PARTNER_OUTREACH_SEND=1`, and a sender provider. Brevo domain providia.app verified but no Providia-branded sender was found in account; no production sender flag. Do not turn it on before an owned-inbox test.
- `lifecycle_message_queue` contains sent records but end-to-end delivery, clicks and return actions require separate evidence; never equate queue status with user engagement.

## Growth principles from source-confirmed cases
1. Marie Martens / Tally (2026): 2.5m users, $6m ARR; product-embedded distribution and free utility; self-reported 43% new user discovery through AI recommendations. https://blog.tally.so/6-years-in-6-million-far/
2. Leo Widrich / Buffer: 100k users attributed to ~150 guest articles in nine months; tracked sign-ups by publication. https://searchenginewatch.com/2012/07/26/how-guest-posting-propelled-one-site-from-0-to-100000-customers/
3. Tyler Denk / Morning Brew: 100k to 1.5m newsletter subscribers in 18 months with multiple channels, including milestone referrals. https://medium.com/the-mission/how-morning-brews-referral-program-built-an-audience-of-1-5-million-subscribers-3315482c1aa5
4. Jeff Raider / Harry's: 85k estimated valid waitlist emails in seven days; source reported 77% referral-sourced. https://tim.blog/2014/07/21/harrys-prelaunchr-email/
5. Ryan Law / Ahrefs (2026): free utility pages peaked at nearly 1m US organic visits/month. https://ahrefs.com/blog/the-free-tools-seo-strategy/
6. Duolingo's growth model: behavior-based new/current/returning/inactive cohorts; ~80% organic acquisition (early 2023). https://blog.duolingo.com/growth-model-duolingo/
These are historical, self-reported outcomes, **not Providia benchmarks**. Google prohibits unoriginal scaled content produced to manipulate results: https://developers.google.com/search/docs/essentials/spam-policies . LinkedIn prohibits unauthorized automation/scraping: https://www.linkedin.com/help/linkedin/answer/a1340567/automated-activity-on-linkedin .

## Additional connector/code audit — 2026-11-06
- `src/lib/distribution/runtime.ts` wires live website and conditional email/Telegram adapters, but social and WhatsApp are **export-only**, according to `src/lib/distribution/adapters.ts`. A scheduled row is not an externally published post. Commission a real official social provider adapter with provider-accepted ID and permitted scopes before enabling unattended posting.
- `src/app/api/cron/growth/[job]/route.ts` only runs growth sense/score/purge; `src/app/api/cron/[job]/route.ts` handles collectors and lifecycle. The separate distribution worker exists at `src/lib/distribution/worker.ts`, but no confirmed recurring invoker is currently executing the 112 scheduled jobs. Verify route, scheduler, claim/complete and credentials before changing queue statuses.
- The connected Metricool primary account exposes one YouTube-connected brand; a second Metricool brand has no social network connected. These do not establish Providia access to Instagram, Facebook, TikTok, LinkedIn, or other official distribution endpoints. Do not attempt cross-posts without correct brand identity and connection.
- A useful directly reported B2B newsletter lead example: Coastal Recruiting said it grew to 20k+ engineer subscribers and 5–7 qualified inbound leads per week via a curated weekly newsletter (vendor-published case study, not independently audited): https://www.beehiiv.com/case-studies/coastal-recruiting . Adapt the high-value opt-in weekly opportunity digest and institutional sponsor lead capture, not unrequested mail blasts.
- GSC Wizard's connected account presently responds subscription_required; the native growth adapter for Google Search Console is `adapter_defined`, not connected. Use first-party analytics and explicitly sourced queries until Search Console owner OAuth is actually commissioned.

## One orchestrated system, not duplicate workers
Retain the **existing** daily initiator and hourly recovery automation. Both must claim the SAME `tracker:YYYY-MM-DD` run with `growth_recovery_claim`, honor its lease, preserve dedupe keys, and never independently repeat completed work. Retain existing 5 baseline objectives (1 verified open scholarship; 3 sourced regional SEO/conversion pages; 5 distinct researched commercial dossiers; 1 ambassador dossier; 1 verified conversion intervention). The additional growth loops below run as independent bounded lanes, never by increasing a quota on a stalled run. The hourly worker resumes failed or overdue independently recoverable work, not duplicating outreach or runs.

### Lane 0 — Identity, source and attribution integrity (P0)
- Unify existing `profiles`, `user_state`, `analytics_events`, `product_journey_events`, and `signup_attribution` across authenticated and anonymous journeys without exposing raw personal data, overwriting profiles, or bypassing consent.
- Events: `landing_view`, `fit_check_started`, `fit_check_completed`, `signup_started`, `signup_completed`, `profile_ready`, `first_eligible_match_view`, `first_saved_opportunity`, `application_started`, `document_prepared`, `return_active`, `plus_checkout_started`, `plus_paid_verified`, `partner_referral_activated`.
- Attribution: first-touch and last non-direct touch, campaign/creator/ambassador/landing identifiers, safe anonymous -> authenticated merge; opt-in consent, no secrets/PII in event metadata; do not invent missing attribution.
- North stars: 12,000 registrations and 5,000 ACTIVE Plus users (user-revised); separately retain legacy 2,000 VERIFIED PAID Plus goal until owner migrates campaign definition. Count paying, sponsored, trial and admin separately; no double counts. Stable active definition: verified entitlement + a qualifying application or opportunity action in trailing 30 days, subject to explicit policy agreement.
- Acceptance: cohort queries can measure accurate D1/D7 return and source-to-save-to-paid; source sums reconcile; tests for anonymous attribution and consent.

### Lane 1 — Discovery, need capture and Fit Check (P0)
- Build one-minute scholarship/application Fit Check against CURRENT strict-verified opportunity runtime. Preview actual matching grants with factual eligibility and deadline BEFORE requesting free registration. Save profile and selected opportunities after sign-in.
- Discover first-party anonymized zero-result searches, top topics, market segments and partner demand; prioritize verified demand, not AI-invented search volume.
- SEO: existing 3 regional pages/day only when uniquely useful with official sources, current eligibility/deadlines, structured links, an accessible tool/action, and tested public GET. No templated or duplicative mass pages. Measure organic/AI citations and signup activation by source.

### Lane 2 — Distribution workers and owned-channel dispatch (P0)
- Diagnose why 112 `growth_distribution_jobs` were scheduled but zero attempts/results. Inspect claim function, worker wiring, channel adapters, scheduled invoker, permissions, credentials by PRESENCE only, and provider API outcomes. Implement idempotent lease/claim, retries, dead letters, provider-accepted external IDs and channel-specific suppression.
- Separate `created`, `published_owned_site`, `exported`, `provider_accepted`, `delivered`, `clicked`, `signup`, `activated`, `paid`. No simulated delivery.
- Owned social publishing: official APIs or explicit permission only; human-approved editorial policies; no prohibited LinkedIn botting, mass DMs, fabricated testimonials or spam. Never auto-post into unaffiliated community groups.
- Attribution: one campaign ID and tagged link per approved channel partner, publication, creator and offer. Stop unproductive lanes after a minimum-sample experiment window.

### Lane 3 — Partnerships, creator syndication, ambassadors (P0/P1)
- Existing `growth_prospects` is canonical lead dossier store. Research decision-makers, verified public contact route, concrete trigger, mutual benefit and permission-based cross-posting; prepare short tailored messages for approval. `ready_for_review` -> `approved_to_contact` -> `sent` must preserve prior qualified research; don't infer delivery from approval.
- Start with campus leaders, student unions, scholarships advisors, career centers, newsletters, creators with actual student audience, community organizers and institutions that fund students. Global reach, starting with an evidence-based engaged cohort, not geographical exclusion.
- Offer embed `/partners/widgets`, verified opportunity board and free scholarship clinic; partnership approval tracked. Institutional sponsored seats proposed separately from consumer subscriptions.
- Outreach remains unsent by automations until explicitly approved; no guessed emails, spam blasts, unauthorized social automation. Exact approved draft required and suppress/opt-out honored. No auto-deploy of outbound mail settings.

### Lane 4 — Product-embedded share/referral (P1)
- Use existing `referral_links`, `referral_link_visits`, `referral_attributions`, `referral_rewards`, `ambassadors`, `ambassador_missions`. Sharing a useful verified shortlist, checklist, study-group board or relevant tool is the entry point.
- Attribute credit only after validated identity and first real activation; dedupe self-referrals and suspicious bursts without overblocking shared campus IPs. Do not create fake accounts or guarantee rewards not funded.
- Milestone rewards should be low-cost, real, clearly disclosed and tied to legitimate referral activation.

### Lane 5 — Reactivation and repeat weekly use (P0/P1)
- One weekly opt-in personalized match/digest using `user_state` consented country/level/field, verified current opportunities, saved applications, authentic deadline and document gaps. Distinguish audience segments new / activated / returning / at-risk / inactive / Plus.
- Use existing `lifecycle_message_queue` but verify provider acceptance and engagement; frequency caps, unsubscribe, bounce handling, no irrelevant repetitive mail. In-app notices remain useful even when email delivery is unavailable.
- Dashboard: a concrete next task and relevant verified funding on `/app`; never manufacture a urgency/deadline event. Track meaningful weekly actives (saved, prepared, applied), not page refreshes.

### Lane 6 — Conversion and sponsored Plus growth (P1)
- Prioritize giving usable free value first; measure upgrades at moments of actual high intent and product success. Valid A/B tests with a single primary metric, guardrails, baseline and exposure data from existing `experiment_*` and `growth_experiment_ledger`.
- Track verified Paystack success, refunds, individual paid entitlement, sponsored organization payment/seat assignment, trial and admin grants distinctly. No target credit for offers or drafts.
- Institution pilot path: verified buyer -> genuine reply -> proposed funded pilot -> contract/payment -> sponsored seats activated -> retained use.
- Do NOT alter pricing, subscriber privileges, payment webhooks or billing without authorized reviewed release.

### Lane 7 — AI discovery and authority (P1)
- Publish source-backed FAQs/eligibility tools with official source date, schema and clear citations. Test actual assistant citations and Google/Bing impressions by available read-only APIs.
- Tally's reported 43% AI discovery is company-specific, not a Providia forecast. Do not create fake question/answer pages solely to manipulate AI models or search engines.
- Measure referral query/UTM and voluntary declared discovery source, separating `chatgpt.com`, other AI sources and unknown.

### Lane 8 — Autonomous growth control & QA (P0)
- Read-only production pulse every run: verified registration count, D1/D7 activation cohorts, accurate active Plus count, verified paid conversions, attributed growth by source, delivery failures, overdue distribution queue, lifecycle results, partner pipeline. Populate existing `growth_engine_observations` only with observed evidence, never forecast as actual.
- Score each channel by activated sign-ups / available sessions and paid outcomes, subject to minimum denominators and saturation. Explicitly state unknown where telemetry missing. Do not optimize for `jobs_created`, `dossiers_drafted` or `articles_written`.
- Weekly loop: collect actual performance -> formulate hypothesis -> implement bounded safe experiment -> verify public/runtime evidence -> measure -> keep, revise or stop. Never mark an unmeasured experiment as a win.
- If a lane fails, preserve independent progress and report precise blockers and next safe action; do not spoof success via changed schedule instructions.

## First 14 days — explicit release gates
**Gate A (D0–D2):** Fix ledger stage monotonicity; verify source freshness and real event user/consent mapping; trace distribution worker and current Brevo sender. Automated smoke and security tests; no production deploy until approval and rollback prep.
**Gate B (D2–D4):** Working claimed distribution with at least one real provider-accepted owned-channel delivery, zero secret leakage, bounded retries; source-to-registration instrumentation checked in a first-party controlled test.
**Gate C (D3–D7):** Fit Check live with a meaningful verified result before signup; first-save and D1/D7 cohorts visible; personalized lifecycle for consenting members, with bounce/opt-out honored.
**Gate D (D7–D10):** Pilot 3–5 approved partners/creators, tagged shared resources, real landing clicks; referral attribution complete for a genuine activation; no promised commission without funded policy.
**Gate E (D7–D14):** Institutional sponsored-seat proposal funnel with distinct commercial attribution; at least two measured experiments with non-zero exposure, honest limitations and decision dates.

### Release engineering / non-negotiable safety
- Low-cost constraint: local or CI tests first, one justified production deploy, not repeated $20 Vercel cycles; no extra paid APIs, no SMS mass delivery.
- Every migration additively staged and reviewed; never mutate production entitlement, auth, source editorial evidence or payment states for metric optics.
- Preserve Vercel production rollback target, export schema-only diff, idempotent retries, freeze current verified assets; verify after deployment with authenticated QA and rollback if guardrails fail.
- One canonical run and recovery lease; never create a competing autonomous worker with write access to the same business operations.
- 100% automated *sensing, research, drafting, owned-site content verification, consented lifecycle and results measurement* after commissioning. Partner approvals, public group distribution permissions, financial commitments and production releases remain controlled actions. This is more sustainable than non-consensual bulk outbound or invented activity.

## Operator dashboard acceptance
Report **running / completed / blocked** independently for content, external distribution, contactable leads, approved and sent emails, partner activations, referrals, first saved opportunities, 7-day users, verified Plus sales and sponsored Plus activations. Preserve source evidence, timestamps and the exact public URLs. A completed ChatGPT scheduler alone is never a completed business operation.
