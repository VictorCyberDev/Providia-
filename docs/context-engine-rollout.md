# Context Engine: state map, flags, migrations and rollout

Branch `claude/kind-hamilton-s9ybsf`. Everything user-visible is behind a flag that defaults **off**. Existing accounts, saved scholarships, documents, applications and URLs are untouched.

## What was found (audit)

| Area | Finding |
|---|---|
| Country persistence (root cause) | `handle_new_user()` (0001, 0075) inserted only `(id, full_name)`. The sign-up country and level travel in auth metadata and were ignored, so `profiles.country` was `''` for every account. Only the `user_state` JSON copy held them. A sign-up finished in another tab (email link) lost them, because the draft lives in `sessionStorage`. `sync.ts` merged with `{...local, ...remote}`, so an empty remote value could wipe a local one. |
| Personalisation gate | `intelProfileOf(profile, personalise)` dropped course, field, result, goals and constraints whenever the optional switch was off, so matching was crippled by default. |
| Requirements | `src/data/matrix.ts` drives onboarding questions per country and is good. Nothing modelled certainty, provenance, precedence, dependencies, destination rules or transcript handling. |
| Analytics | `/api/t` is deliberately anonymous (daily-salted visitor hash, event names only, properties dropped). It cannot measure activation or D1/D3/D7/D30 per account. |
| Storage | `vault` bucket is private; select/insert/update/delete policies are scoped to the user's own folder (0001, 0007). Read from the migrations only; not exercised against a live project. |
| Nav | Already five tabs (Home, Opportunities, Learn, Career, Me). `tests/unit/twin-nav.spec.ts` was stale against it. |

## What exists now

- `src/domain/context`: canonical `ProvidiaUserContext`, location provenance (`user|signup|institution|ip|imported`, `confirmed|inferred|unknown`), merge rule, legacy adapter, essential vs optional personalisation.
- `src/domain/academic`: AcademicSystemRegistry (11 countries + generic fallback, wraps the matrix), `AcademicResult` (never converted), local document labels, result vocabulary.
- `src/domain/requirements`: `RequirementDefinition`, layered rules, precedence, dependencies, resolver, versions (`ctx-1.0.0`, `rules-2026-11-03`).
- `src/domain/actions`: action resolver (requirement to real route), readiness, Next Best Action.
- `src/domain/transcript`, `src/domain/institutions`: Transcript Assistant guidance; institution model (registry ships **empty**).
- `src/domain/localisation`: deadlines keep source time zone; funding keeps official currency.
- `src/domain/analytics`: event vocabulary, PII scrubbing, activation, north-star, retention, return attribution, lifecycle copy.
- `src/lib/flags.ts`, `profile-context.ts`, `context-bridge.ts`, `product-events.ts`.
- UI: `SmartNextStep`, `EducationCountryPrompt`, `ApplicationRequirements`, `TranscriptAssistant` (+ `/app/applications/[id]/transcript`), contextual result tool at `/app/tools/cgpa?for=&app=`, `FirstMatches`, simplified nav.

## Flags (`NEXT_PUBLIC_FLAG_<NAME>`: `on` | `off` | `internal` | `pct:<n>`)

| Flag | Default | Controls |
|---|---|---|
| CONTEXT_ENGINE_V1 | on | Read model only; no visible change |
| LOCAL_REQUIREMENTS_V1 | off | Reserved for shadow comparison of resolver vs legacy (see limitations) |
| SMART_ACTIONS_V1 | off | Requirements panel on the application page |
| VISUAL_OPPORTUNITIES_V1 | off | Reserved: visual opportunity cards (not built) |
| SMART_HOME_V1 | off | Home next-step card; nav = Home, Scholarships, Applications, Profile |
| TRANSCRIPT_ASSISTANT_V1 | off | `/app/applications/[id]/transcript` (off: redirects to the ordinary Documents upload) |
| NEW_ONBOARDING_V1 | off | No intent chooser; level + course, then real matches |

Rollout: `internal` (admin/test accounts) -> `pct:5` -> `pct:25` -> `pct:100`. Set per environment in Vercel; nothing is hard-coded.

## Migrations (apply in order; both additive and re-runnable)

- `0138_context_engine_profile.sql` (needs 0001, 0007, 0075): nullable columns `citizenship_countries`, `education_country`, `residence_country`, `destination_countries`, `location_provenance`; repairs empty `profiles.country/level` from the user's own `user_state`; legacy `country` becomes an **inferred** education-country candidate; `handle_new_user()` now persists sign-up country/level; `profile_apply_context(jsonb)` enforces the merge rule on the server.
- `0139_product_events.sql`: `product_events` (RLS on, no client policies), `record_product_event()` (allow-listed names, 1 KB cap, 120/min), `product_activation_summary()` (service role only).

Rehearsed on a scratch Postgres 16 with `scripts/rehearse-migrations.sh` plus `tests/sql/context-engine.sql`. **Not applied to any hosted project.**

## Production gates (cannot be done from code)

1. Apply 0138 and 0139 to staging, run `tests/sql/context-engine.sql`, then production.
2. Set the flags per environment (all off by default).
3. Decide the privacy position for account-linked events: they are recorded only when the person's optional "anonymised improvement data" choice is on. Update the privacy copy if that is not the intended basis.
4. Populate institution records only from checked registrar sources.
5. No scheduled lifecycle job sends the new messages yet (see limitations). Do not claim automatic delivery until one is commissioned.


---

# Update (second tranche)

## Verified against production (read-only metadata queries, no writes)

- `profiles`: 244 rows, **244 with an empty `country`**: the sign-up bug is real and live.
- Migrations 0138 and 0139 are **not** applied (new columns: 0, `product_events`: 0).
- pg_cron `lifecycle-messages` (every 4 h), `briefing-daily`, `briefing-urgent`, `collector-daily` are active and their last runs succeeded. That proves the scheduler fires; it does not prove emails are delivered (needs the sender key and a seeded test recipient).
- There is a single Supabase project (production). **No staging project exists.** Nothing was applied anywhere hosted.

## What changed

| Area | Now |
|---|---|
| Country | Sign-up chip = phone country only. Education country is an inferred suggestion until confirmed ("Where are you currently studying?", Home prompt, Profile). IP never replaces anything a person, sign-up or import said (TS + SQL). |
| One next step | With `SMART_ACTIONS_V1` the legacy "Next best action" block only shows once all requirements are ready. Home uses one card. |
| Save through sign-up | `pending-intent` (24 h, localStorage) is completed once after sign-in, with a confirmation, then returns to the scholarship (or the new application). |
| Scholarships | `VISUAL_OPPORTUNITIES_V1`: For You / Saved / Browse (search kept), visual cards (approved image, else logo, else Providia fallback), detail hero with why it fits, roadmap, official source. |
| Applications | `SMART_ACTIONS_V1`: cards with "N of M required items ready", one Continue, lifecycle mapped on read. Stored states untouched. |
| Requirements | `LOCAL_REQUIREMENTS_V1`: resolved "what you still need" on the detail page, and runtime shadow comparison with the legacy readiness (category names only). Across all 45 real listings and three student situations: 0 disagreements. |
| Ask | Safe structured context (no documents); "What should I do next?" and "Why is this a match?" answered from product state. |
| Learn / Career | Real courses inside requirements; Career link only after a save or application. |
| Profile | "What Providia knows", why each field is used, correct education country; outcome-style completeness; How Providia works (`/app/help/how-it-works`). |
| Transcript | Unknown policy uses the exact wording with "View official requirement". Policy model has source, checkedAt, confidence, platform delivery. Institution registry still **empty** (no source was verified). |
| Analytics | 24 events; essential vs optional tiers; essential account-linked tier is OFF (see `docs/analytics-privacy.md`). |
| Flags | `internal` = admin account via a cached probe, same value on every screen; `useFlag` hook; `pct:n` is a stable hash of the account id. |
| Lint | `npm run lint`: 0 errors (6 pre-existing fixed). CI runs it. |

## Staging validation (blocked: needs a staging project)

Run `scripts/staging-verify.mjs` against a staging project that has 0138 and 0139 applied. It checks sign-up persistence, the merge rule, RLS, cross-device state and conflict, storage isolation and signed-URL expiry, and product events, then deletes its test users. It refuses to run against the production ref.

Options to unblock: create a Supabase project for staging, or approve a Supabase development branch of the production project (this has a cost). Either needs the owner's decision.

## Flag defaults (unchanged)

All user-visible flags default off. Recommended order: `internal` for all, then `pct:5`, `pct:25`, `pct:100`, each after staging passes and errors are healthy.
