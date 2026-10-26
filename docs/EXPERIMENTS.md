# Growth learning and experimentation (M28)

The learning loop around the Growth Runtime (`docs/GROWTH_RUNTIME.md`): measure outcomes across search, product, learning,
conversion, distribution, referrals and partnerships, and learn from them without ever changing what is true.
An experiment changes how something is **presented** or **when** something non-authoritative happens. It never changes eligibility,
verification, evidence, scholarship facts, payment authority or anything else that is deterministic server truth. AI is not
involved in any decision here: assignment, statistics, guardrails and recommendations are deterministic code; decisions are
recorded acts of the operator.

## Where things live

| Part | Where |
| --- | --- |
| Pure domain (surfaces, definition, assignment, statistics, guardrails, analysis, decisions and learning) | `src/domain/experiments/` |
| Service, handlers, SSR assignment, exposure | `src/lib/experiments/` |
| Operator API, public exposure/metric endpoints, admin read API, cron sweep | `src/app/api/experiments/` |
| Beacon and read-only admin view | `src/components/experiments/` |
| Registry, exposure, analysis and decision tables, verbs, read models | migrations `0080`-`0084` |
| SQL tests | `tests/sql/experiments-core.sql`, `tests/sql/experiments-grants.sql` |
| Unit tests | `tests/unit/experiments-*.spec.ts` |

M28 **extends** the M18 tables `growth_hypotheses`, `growth_experiments`, `growth_experiment_outcomes` and `growth_decisions`
additively (new nullable columns, a guard trigger, new tables). It does not replace them.

## 1. Pre-registration: the system refuses to start an experiment without it

`define_experiment` stores a complete, validated definition as a **planned** experiment. `start_experiment` pre-registers it
(`preregistered_at`), hashes it (`definition_hash`) and sets it **running**. The definition must contain:

* a **hypothesis** (statement of at least 20 characters) with a pre-registered **prediction**: direction (`increase` | `decrease`) and a minimum worthwhile effect;
* a **primary metric** (binary: a unit converts or does not);
* at least one **guardrail**, each with a metric, a maximum tolerated absolute harm and a minimum exposure per variant;
* a **minimum sample size per variant** (at least 100), a **planned sample**, a **minimum duration** (at least 7 days, one weekly cycle) and a **maximum duration**;
* an allow-listed **surface**, a **unit** (`anonymous` | `user`), a **layer range**, a salt, an optional **population**;
* **variants** (2-8, exactly one control) that each declare accessibility, privacy and truth metadata (section 4);
* an alpha level and, optionally, a pre-registered alpha-spending rule (section 6).

Refusal is enforced three times so there is no side door:

1. **Domain (`src/domain/experiments/definition.ts`)**: `parseDefinition` / `assertStartable` return or throw every issue by code (`missing_hypothesis`, `missing_primary_metric`, `missing_guardrail`, `sample_too_small`, `duration_too_short`, `denied_surface`, `variant_accessibility`, ...). The API answers `422 {"error":"refused","issues":[...]}` and writes nothing.
2. **SQL define/start** re-run the same checks (`experiments_prereg_problems`), and `define` refuses to store a definition that could never be pre-registered.
3. **Guard trigger on `growth_experiments`**: no writer, **including the older `growth_api_record_experiment` verb**, can move an experiment to `running` or `completed` (or set `started_at`) unless it is pre-registered (`experiments:not_preregistered`); a pre-registered row is **frozen** (hypothesis, metrics, guardrails, variants, sample plan, layer, salt, population, alpha: `experiments:frozen`); `stopped` and `completed` are terminal; two running experiments of one layer cannot overlap (`experiments:layer_overlap`).

Because the definition is frozen and hashed at start, nothing can be re-defined after looking at data, and every analysis snapshot
carries the hash it was computed against (a mismatch is refused: `experiments:definition_changed`).

## 2. Deterministic, sticky, SSR-safe assignment

`src/domain/experiments/assignment.ts` is pure: no `Math.random`, no clock, no storage, no DOM (asserted by a test that scans the source).

```
subject  = "a:<anonymous id>"  or  "u:<user id>"            (namespaced so they can never collide)
layer    = murmur3("layer:<layerSalt>:<layerKey>:<subject>") mod 10 000
variant  = weighted pick by murmur3("var:<salt>:<experimentKey>:<subject>") mod 10 000   (independent hash)
```

* **Sticky:** the answer is a function of the subject and the frozen definition only. Same subject, same variant, on every request, server and render. There is no localStorage dependence.
* **Mutually exclusive layers:** experiments in one layer own **disjoint bucket ranges** of the layer hash, so a subject is in at most one of them; the range width is the traffic share. The variant hash is independent of the layer hash, so enrolment does not skew the split (tested with chi-square on 100,000-200,000 subjects).
* **Population never guesses:** if the population restricts country, device or sign-in state and that context is unknown, the subject is **not enrolled** (`unknown_context`).
* **Not running means default:** a planned, stopped or completed experiment enrols nobody; the page renders its default experience.
* **The anonymous id** is a first-party cookie `pv_xid` (32 hex chars) minted by the edge proxy (`docs/integration/experiments.md`) so the server render and the later exposure beacon see the same id. A `unit: "user"` experiment uses the signed-in user id and enrols nobody who is signed out.

```tsx
// server component
const a = await getAssignment(await publicRpc(), "exp-cta-label", { headers: await headers() }, userId);
return a.variant === "benefit" ? (<><Cta label="Find my scholarship" /><ExposureBeacon experiment="exp-cta-label" /></>) : <Cta label="Start" />;
```

(`getAssignment` takes the public RPC door from `src/lib/experiments/db.ts`; calling it reads the cookie and so makes that route dynamic.
For a statically cached public page, render the default and let a client island choose, or do not experiment there.)

### Exposure logging

Exposure is logged **only when the variant is actually rendered**: `<ExposureBeacon experiment="...">` is rendered inside the variant branch and
POSTs `{experiment}` after mount. It renders nothing, so it cannot affect layout, focus order or accessible names.

* The body is only the experiment key. The server takes the subject from the cookie/session and **recomputes the variant**, so a client cannot claim a variant it was not given.
* **Idempotent:** one row per `(experiment, subject_hash)`; a second exposure never changes the first variant.
* Only **running** experiments log exposure. Failures answer `204`; they never break the page. Cross-site POSTs are ignored.
* Stored is `sha256(experimentSalt:subject)`, never the raw id: it is not linkable across experiments and adds **no new personal data**.
* Metrics (`/api/experiments/metric`, or `logMetric` in server code) are stored only for an **exposed** subject, on a metric the experiment **declared**, once per subject, and are counted only after first exposure.
* Known limit: a visitor can mint cookies and inflate their own exposures. The sample-ratio check and the minimum-exposure rules are the defence; the endpoint is not trusted.

## 3. Allow-list and hard deny-list

Default is **deny**: a surface must be an exact member of the allow-list (`ALLOWED_SURFACES`, mirrored in the `experiment_surfaces` table) **and** must not trip the deny list.

Allowed (area): `copy.landing_headline`, `copy.cta_label`, `layout.landing_sections`, `pricing.presentation` (conversion, **only if the billing owner opts in**, recorded on the definition with a reference);
`copy.empty_state`, `copy.onboarding`, `order.onboarding_steps`, `order.home_modules`, `reminder.timing`, `reminder.copy` (product);
`copy.search_suggestions`, `layout.explore_cards` (search); `copy.learn_intro`, `layout.learn_catalogue` (learning);
`distribution.post_copy`, `distribution.post_timing` (distribution); `referral.invite_copy` (referrals); `partnership.outreach_copy` (partnerships).
Surfaces that message people (`reminder.*`, `distribution.post_copy`, `referral.invite_copy`, `partnership.outreach_copy`) require a **trust** guardrail;
`pricing.presentation` also requires a **product_clarity** guardrail and the billing opt-in. Price, entitlement and what a plan includes are denied even then.

Hard **deny list** (enforced in `surfaces.ts`, in SQL `experiments_surface_deny_rule`, and here). A surface id, a variant's declared `touches`, or any variant parameter **name** (at any depth) containing a token is denied, so a definition touching a denied surface fails validation:

| Rule id | Why | Tokens |
| --- | --- | --- |
| `scholarship_truth` | scholarship and opportunity facts are verified truth | scholarship, opportunity_fact, deadline, award, funding_amount, provider_fact |
| `eligibility_truth` | eligibility is deterministic server logic | eligib, qualif |
| `verification` | verification state is evidence-backed | verif, provenance, source_trust |
| `evidence_rules` | evidence levels decide what a learner has shown | evidence, skill_level |
| `readiness_rules` | readiness is computed, not presented | readiness |
| `mastery_rules` | assessment, grading, mastery and completion are deterministic | mastery, assessment, grading, rubric, completion |
| `certificates` | issued only by deterministic completion rules | certificate, credential |
| `security` | security controls are never varied | security, csrf, rate_limit, captcha, csp, cors |
| `authentication` | authentication and sessions are never varied | auth, login, password, session, token, signin, signup_verification |
| `payment_authority` | payment authority and entitlement are never varied | payment, paystack, billing, entitle, subscription, price_amount, pricing.amount, pricing.entitlement, plan_gate, paywall_gate |
| `scam_analysis` | risk analysis must not depend on a variant | scam, risk_score, fraud |
| `ranking_truth` | ranking/priority change what is shown as best; Plus status must not affect them | ranking, priority, fit_score, match_score, plus_status |
| `truth_change` | anything that changes what is true | truth, canonical, ledger |

`tests/unit/experiments-surfaces.spec.ts` asserts the SQL and TypeScript lists carry exactly the same rules, tokens and allow-list rows, and that every rule id is documented in this file.
The database role that runs the verbs (`experiments_owner`) holds privileges on `experiment_*` and a few `growth_*` tables only; it has no privilege on payments, profiles, referrals, evidence, certificates or `auth` (asserted in `tests/sql/experiments-grants.sql`).

## 4. Variant metadata: accessibility, privacy, truth

Every variant (the control included) must declare:

* `a11y`: `keepsFocusIndicators`, `keepsAccessibleLabels`, `keepsKeyboardOrder`, `keepsContrast`, **all true**. A missing or false declaration fails validation. This is metadata plus tests; it is not a substitute for reviewing the variant, which the declaring author owns.
* `privacy.collectsNewPersonalData: false`.
* `changesTruth: false`.
* `touches`: the surfaces it changes (every one allow-list checked); the control touches nothing.

## 5. Guardrails and automatic stop rules

Kinds: `trust` (complaint / report / unsubscribe rate), `source_quality`, `accessibility`, `privacy`, `product_clarity`. Each guardrail is a binary harm metric,
measured per exposed unit, with a pre-registered `maxAbsoluteHarm` (treatment rate minus control rate) and `minExposurePerVariant`.

| Status | Meaning |
| --- | --- |
| `ok` / `watch` | measured, enough exposure, within the limit (`watch` above half of it) |
| `breached` | enough exposure and harm above the limit: **the experiment stops automatically** |
| `insufficient_data` | fewer exposures than the guardrail's minimum: not a pass |
| `unmeasured` | no data: **unknown, not safe**, never treated as a pass |

A breach is a *blocking* analysis: the only decision that can be recorded is `stop`. The cron sweep (`/api/experiments/sweep`, section 8) evaluates every running experiment, so a breach, a sample ratio mismatch or corrupt counts stops it without anyone looking.
A guardrail breach never refutes the hypothesis (it leaves it `inconclusive`).

## 6. Analysis: statistics and recommendation

All pure and unit-tested against hand-computed values (`src/domain/experiments/stats.ts`, `analysis.ts`).

* **Two-proportion z-test with Yates continuity correction:** `z = (|p2 - p1| - (1/2)(1/n1 + 1/n2)) / sqrt(p(1-p)(1/n1 + 1/n2))`, pooled `p`, two-sided p-value; **confidence interval** for the difference with the unpooled variance plus the correction. Example: 100/1000 vs 130/1000 gives z = 2.0326, p = 0.0421, 95% CI [0.0011, 0.0589].
* **Sample-ratio mismatch:** chi-square goodness of fit of exposures against the planned weights, strict threshold p < 0.001. A mismatch means assignment or logging is broken, so the experiment is invalidated (blocking stop).
* **Alpha spending (peeking protection):** with **no** pre-registered rule the experiment is analysed **only at the planned sample**; earlier looks return `extend` with `peeking_blocked`, in either direction. With a pre-registered **O'Brien-Fleming-type** rule, `alpha*(t) = 2 - 2 Phi(z_{1-a/2} / sqrt(t))` is spent incrementally per look (`t` = information fraction, `min(exposed)/planned`), so an interim look needs a far stricter boundary (about 0.0056 at half the sample) and the increments sum to the total alpha.
  The incremental spend is conservative relative to the exact group-sequential boundary.
* **Multiple variants** share the alpha with a Bonferroni split.

Recommendation order (each returns the numbers and the reasons):

1. Corrupt counts or SRM: **stop** (blocking).
2. Guardrail breached: **stop** (blocking).
3. Below the minimum sample in any variant, or below the minimum duration: **extend**. **A winner is never declared below the minimum sample** (property-tested). If the maximum duration passes without the minimum sample: **inconclusive** (underpowered).
4. Before the planned sample: **extend** unless a spending rule was pre-registered and the stricter boundary is cleared.
5. At the horizon: **ship** only if significant in the pre-registered direction, the improvement interval is above zero, the gain is at least the pre-registered minimum effect, and **every guardrail is positively clear**. Significant harm: **stop**. Otherwise **inconclusive** (not "no effect").

Limits, stated plainly: binary primary metrics only (no continuous metrics); the unit is a subject (no clustering); no novelty-effect modelling beyond the minimum duration.

## 7. Decisions, learning artifacts, and the "what we learned" read model

`evaluate_experiment` stores an append-only **analysis snapshot** (the full result, the counts, the definition hash). The snapshot cannot claim more units than were observed and
a `ship` snapshot below the minimum sample or duration is refused by SQL.

`record_decision` records `ship | stop | extend | inconclusive` against a snapshot with the **supporting observation ids** (`growth_demand_observations`):

* `ship` is possible only if the snapshot recommends `ship`; a blocking snapshot can only be `stop`; deciding against the recommendation needs a written reason (at least 20 characters). The same rules run in TypeScript and SQL.
* The decision is append-only, completes or stops the experiment, sets the hypothesis status (`supported` only on a clean ship; `refuted` only on a significant primary-metric harm; otherwise `inconclusive`), and writes per-variant rows into `growth_experiment_outcomes` (which itself refuses `supports`/`refutes` below `min_sample`).
* When observation ids are cited it is **mirrored into the M18 `growth_decisions` log** with those observations as `growth_decision_evidence`. With none cited, the analysis snapshot is the evidence and no growth decision row is invented (that log requires observation or signal evidence).
* A **learning artifact** (`experiment_learnings`) states what the evidence does and does not show, built deterministically from the numbers. An inconclusive result reads "reached no conclusion ... not evidence of no effect".

The read model (`learned` verb, `buildLearnedReadModel`) groups artifacts into `adopt`, `keepControl`, `unresolved`, and three consumer feeds:

* `demandHints`: how experiments bore on a growth demand object (advisory; it never edits demand truth);
* `plannerHints`: surfaces with conclusive learning to reuse in content and distribution (authority planner);
* `prioritisation`: per area, how much is conclusively known, and **areas with no evidence at all** (unknown stays unknown).

## 8. APIs

All narrow, zod-validated (`.strict()`), idempotent, audited (`experiment_audit_log`, a hash of the canonical body, never the body).

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /api/experiments/define_experiment` | `GROWTH_OPERATOR_TOKEN` | store a validated definition as planned; `422 refused` with issue codes otherwise |
| `POST .../start_experiment` | operator | pre-register, hash, freeze, run |
| `POST .../stop_experiment` | operator | manual stop with a reason |
| `POST .../evaluate_experiment` | operator | analyse live counts, store a snapshot, auto-stop on a blocking result |
| `POST .../record_decision` | operator | decision with supporting observation ids |
| `GET\|POST .../list_experiments`, `get_experiment`, `learned` | operator | reads |
| `POST /api/experiments/exposure`, `/metric` | none (cookie / session subject) | exposure and client-observable metric events (section 2) |
| `GET /api/experiments/admin` | admin (`ADMIN_EMAILS`) | **read-only** list + read model for the admin page |
| `GET\|POST /api/experiments/sweep` | `CRON_SECRET` | evaluate every running experiment (auto-stop); `?purge=1` deletes raw rows of experiments ended over 395 days ago |

Operator conventions are the Growth API's: Bearer token compared in constant time (404 on missing/short/wrong or unknown verb), `Idempotency-Key` (8-128 chars) on writes
(same key + same payload replays, same key + different payload is 409), rate limit 120/min counted from the audit table, 256 KB body limit, validation errors return paths and messages only.
SQL errors raised as `experiments:<code>` map to 4xx (`not_found` 404; `exp_key_taken`, `bad_transition`, `layer_overlap`, `frozen`, `definition_changed`, `idempotency_key_reused` 409; the rest 422).

## 9. Honest gaps

* The admin **page** (`/admin/experiments`), the nav link, the `pv_xid` cookie in the proxy, the pg_cron schedule and the cron route are outside the owned paths; they are written out in `docs/integration/experiments.md` and are **not applied**.
* No experiment is wired into a real surface yet. The beacon, `getAssignment` and the metric hooks are the integration points; until a page uses them, nothing is running and every area is "no evidence".
* Metric events for server-side harms (unsubscribe, report, complaint) must be emitted by their owners via `logMetric`; M28 does not read other tables to infer them.
* Binary metrics only; no sequential interval (the spending rule controls the test, the reported CI is the fixed-alpha one at the look's available alpha).
* The accessibility guardrail is declared metadata plus a measured rate when one exists; it cannot prove a variant is accessible.
