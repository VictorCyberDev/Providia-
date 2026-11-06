# Providia founder-to-engine playbook — 2026-11-06
Status: source-grounded implementation register. This file turns the founder-case studies and the user-supplied **Providia Hypergrowth Research — Beyond 12,000 Sign-ups** into measurable product and growth work. **Only the Authority distributor and aggregate snapshot are live at the time of writing; new Fit Check code is staged in a draft PR.**

## Success contract
North star A: 12,000 total registrations. North star B: 5,000 **active** Plus users, separating consumer-paid, institution-sponsored and nonpaying grants. Legacy 2,000 verified-paying subscribers remain separately tracked until the owner changes the official goal. Product primary metric: 7-day **meaningfully active students** (verified legitimate action such as saving an opportunity, editing an application, reviewing a document), not raw page views.

Baselines on 2026-11-06: 245 profiles, 1 verified payment; 236 user-state records, 196 onboarded, 41 with saved opportunities, 41 with applications, 93 with vault items; 0 signup_attribution claims, 0 observed growth-engine outcomes. Exact person-linked retention unknown, never assumed zero.

## Founder strategies → software → measurable acceptance

| Source / insight | Providia automation and product change | Implementation home | Measured outcome | Safety / release gate |
|---|---|---|---|---|
| **Marie Martens / Tally** — useful free product; sharing inside the product; AI discovery | Pre-signup Fit Check and relevant, shareable list; distinct campaign attribution; branded share CTA; authentic Q&A/schema from live official opportunity sources | **Staged:** `src/app/(web)/fit-check/page.tsx`, `src/lib/fit-check.ts`, `src/components/web/FitCheckShare.tsx`; existing `TouchCapture`, `signup_attribution` | `fit_check_completed`, `fit_check_share_copy`, source-tagged visits, eligible registrations, first saved applications | Only current, trustworthy official-source listings; no claimed win probability; don't store private student details in share link. AI traffic only if observed. |
| **Ryan Law / Ahrefs** — tools answering immediate demand outperform generic articles | Country-sensitive CGPA calculator, transcript planner, deadline helper, application-readiness checklist: use existing tool components, not duplicate calculation code; each gives free value before signup | Existing CGPA/document/check modules and `src/data/runtime.ts`; new landing routes after source/fact audit | Search-entry visitors → tool use → completed assessment → signup → first save; per-country tool performance | Accuracy tests for local academic scales; official-source citations; no thin AI SEO pages. |
| **Leo Widrich / Buffer** — 150 permissioned guest articles, tracked signups | Research external student newsletters, campus publications and scholarship blogs; prepare authentic editor-specific pitches and articles; submit for review; use tagged canonical URLs | Existing `growth_prospects`, decision-maker research, `growth_outreach`, `growth_distribution_jobs` for **owned** outputs | Accepted guest placements; verified referral clicks, attributable registrations, activated students and replies | No scraping, unauthorized posting, fabricated publishing or unsolicited mass email. Every first outbound email stays user-approved. |
| **Tyler Denk / Morning Brew** — milestone referrals contributed to newsletter growth | Sharing a verified shortlist, study-group board, or completed useful readiness checklist; unique attribution; meaningful milestones based on real referred activations | Existing `referral_links`, `referral_link_visits`, `referral_attributions`, `ambassador_missions` | Verified referred activations and D7 return, not raw invitations; fraud and self-referral incidents | No hidden personal data, pre-funded rewards, or incentives to create fake registrations. |
| **Jeff Raider / Harry's** — fast launch challenge + multi-tier referrals | Time-bounded Scholarship Application Week challenge: one daily action, student tools, shareable public resources, group/campus partner referral codes | Existing ambassadors/campaigns + `src/app/app` saved/application journey; new campaign landing and mission templates only if validated | Campaign landing-to-activation, completion of genuine application steps, peer activation | Real dates, no invented scholarship deadlines, no forced invites or non-consensual group posting. |
| **Luis von Ahn / Duolingo** — retention and reactivation cohorts | Segment new/unactivated, first-save activated, returning, at-risk, inactive, Plus; notify only on actual match or application changes; prioritize weekly progress not fake streaks | Existing `user_state`, `lifecycle_message_queue`, `src/lib/retention/runtime.ts`, `src/lib/growth-os/lifecycle-delivery.ts` | D1/D7/D30 user-linked meaningful retention once privacy-reviewed measurement is commissioned, helpful notification click-through, Plus activation | Consent, unsubscribe, per-user frequency caps, suppression; don't infer retention from `user_state.updated_at` alone. |

## Additional research converted into operational requirements

1. **Application command center:** /app must surface the next *real* deadline, a genuinely missing document, newly eligible opportunities, and one actionable next task. Existing user_state shows 65 applications and 85 letters, so prioritize turning those actions into repeat usage. Check for static/public catalogue divergence first.
2. **Personalized weekly opportunity drop:** country/level/field and opt-in interests from canonical user_state, official-source freshness, and saved-opportunity context. Existing digest consent: 6 enabled, 230 disabled (Nov 6); cannot silently opt in the rest.
3. **UNICEF FunDoo pattern:** when a provider is connected, offer an opt-in question-and-response bot through one channel (Telegram or approved WhatsApp templates), linking back to Providia as system of record. Currently WhatsApp/social are export-only.
4. **Bold.org pattern:** incentivize genuine educational/app progress and legitimate referrals. Use existing ambassador mission infrastructure; no vanity gamification or paid incentives without a funded policy.
5. **Campus and creator deployment:** curated opportunity boards, clinic pack, per-campus tagged links, genuine session activity; pilot with five permissioned campus/creator partners before scaling.
6. **Scholarships360 pattern:** also sell verified sponsored-seat pilots and provider distribution/analytics to legitimate institutions, with buyer consent and clear contractual scope; keep sponsored Plus distinct from verified consumer paid Plus.
7. **Revenue funnel:** free tools demonstrate genuine value; Plus unlocks supported additional workflows; monitor accepted Paystack receipts, useful activation and retention, not checkout button taps or plans.
8. **AI/search discovery:** index high-quality canonical tool and scholarship pages with up-to-date sourced facts; use `noindex` on arbitrary parameterized results; track observed assistant referral attribution, never fake AI citations or scale near-duplicate pages.

## Activation campaign — seven useful sessions
- Day 1: scholarship Fit Check; 3 verified opportunities; track `fit_check_completed`, signup and first save.
- Day 2: application readiness and missing docs; track application step or document action.
- Day 3: Scam Shield / official-source verification; track genuine use and downstream saves.
- Day 4: save one relevant verified shortlist item; track first save and campaign referrals.
- Day 5: document and letter prep; track real application progression.
- Day 6: invite an **authorized** campus organization to host a verified public opportunity board; assign tagged URL; record qualified visit.
- Day 7: return-and-progress session; measure meaningful return and survey friction.

Do not claim this calendar is executing unless campaign-specific assets, channel permissions, live URLs and measured events exist.

## Release and autonomy boundaries
- Existing 08:00 WAT daily and hourly recovery workers use the same canonical business run and lease; do not spawn a second production writer.
- Authority distribution cron is restored and active (every 15 minutes); web sends are DB-published-state acknowledgments, not independent public HTTP evidence; social/WhatsApp exports are not sends.
- Technical research, planning, owned-site editorial publication after evidence checks, opt-in lifecycle notices, and measurement can be automated. Independent external first contact, restricted platform posting, payment, entitlement modifications and paid campaigns require proper authorization.
- Every growth experiment must include hypothesis, minimum exposure, primary metric, guardrails, decision date, rollback, and a **verified** outcome. Never fabricate.
- Before rollout: GitHub CI pass, full app build, authenticated QA for attribution and signup, public GET verified for the Fit Check and one shared click, legal consent review for user-linked retention, one justified production deploy, rollback target preserved. No repeated Vercel churn.

## Detailed source context
- User-supplied research file: `Pasted text(20261106-153522).txt`, titled *Providia Hypergrowth Research — Beyond 12,000 Sign-ups*. Source-derived ideas above are requirements, not proof of implementation.
- Previous founder/source links in `AUTONOMOUS_GROWTH_INTEGRATION_2026-11-06.md`. Cases are historical/self-reported; none represent an assured Providia growth rate.
- Owner-led acquisition acceptance: source-attributed registrations AND actual activated users. No empty automated success labels.
