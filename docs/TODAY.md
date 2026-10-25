# Providia Today and the newsroom (M21)

The daily intelligence layer: a **public edition** anyone can read, a permanent-URL **newsroom**, an **Atom feed**, and a **personalised
edition** inside the app. Every factual claim is traceable (see `docs/AUTHORITY.md`) and **nothing is invented**: if nothing is newsworthy,
the edition says so.

## Franchises (typed formats, one compiler each)

`src/domain/today/types.ts` declares ten; `franchises.ts` / `edition.ts` compile them. Public headings use "checked", not "Verified": the trust
glossary (`src/lib/trust-glossary.ts`, test `r0-glossary`) keeps the word "Verified" off public surfaces. Internal ids keep their names.

| Franchise (public title) | Id | Nature | Built from |
| --- | --- | --- | --- |
| Providia Today | `providia_today` | edition | the scan of the day, the items below, the open inventory |
| New Opportunity | `new_opportunity` | news | a listing whose own `lastVerified` falls in the last 7 days, still open, trust `verified`, not a warning |
| Recorded Change (`verified_change`) | `verified_change` | news | a field check with status `changed` and a date, within 14 days. **Never inferred from two values**; no old/new value is stated |
| Closing Soon | `closing_soon` | news | confirmed deadlines in the next 14 days, earliest first, day counts computed |
| Opportunity of the Day | `opportunity_of_the_day` | spotlight | open, checked, **not sponsored**, >= 3 days left, picked by a fixed date-seeded rule (stated on the page) |
| Career Question | `career_question` | spotlight | a growth demand object (scored, >= 5 distinct users) matching a framework role; answered from the authored framework. Only "people asked about this role" is shown, never what they typed |
| Skill Signal | `skill_signal` | spotlight | one framework skill, the courses that teach it, the roles that need it (demand match first, else date rotation) |
| Career Pathway | `career_pathway` | spotlight | an authored learning path as a roadmap with milestones |
| Application Clinic | `application_clinic` | spotlight | the CONFIRMED requirements of one open listing as a checklist, with the unconfirmed count stated |
| Work Simulation Spotlight | `work_simulation_spotlight` | spotlight | an authored simulation (scope, minutes, skills it can evidence, synthetic-data notice) |

"New funding" and "Internships and fellowships" are sections of the edition over the same new items (by funding / type).
"Newly checked" does **not** claim a listing is new to the web, only that Providia confirmed it on its official page in the window.

## No-news days

The edition always lists the five news sections; an empty one says "Nothing to report today." When nothing was newly checked, nothing
changed and nothing closes soon, the headline and summary say exactly that, traced to a computed scan fact (`scan:<date>`, a record of the
counts the compiler saw, not a verification event), the open-inventory block still reports what is open (real and useful), and the
evergreen picks are labelled "not news". With no open listings at all there is no utility block, so the planner refuses to publish and
the page says the edition is unavailable instead of inventing one.

## Public pages (server-rendered, no client JavaScript)

* `/today`: today's edition. `/today/<yyyy-mm-dd>`: archive; only editions stored on their own day exist (a past day is never rebuilt from
  today's data, it 404s).
* `/newsroom`: items grouped by franchise. `/newsroom/<slug>`: permanent URL per item; links to the underlying programme page, shows the
  provenance table (fact, checked date, recorded-from URL), the official sources, and the date facts were last recorded (never "today";
  "No fact date recorded" when unknown). Article JSON-LD states only the headline, description, `dateModified` (omitted when unknown),
  `datePublished` (only for stored items) and the official sources as `citation`.
* `/newsroom/feed.xml`: Atom 1.0; an entry with no recorded date is left out rather than given an invented timestamp.
* Read path (`src/lib/today/public.ts`): the database first (rows written by the cron), else compiled live from the repository's data and
  marked as such on the page. ISR `revalidate = 900`.

## Personalised edition (`/app/today`, `/api/today/personal`)

Server-side compiled read model over the same facts. **Privacy contract:**

* The only inputs are the allowlisted `TodayContext` (country, level, fields and goals only when "Personalise matches" is on, career goal,
  lifecycle stage, saved and tracked listing ids, enrolled and completed course slugs). `sanitizeContext` drops everything else, so CGPA,
  date of birth, phone, institution, guardian, exam results and documents can never enter.
* Signed in: the server reads only the caller's own `user_state` row (id from the session, never from the request). No account: the local
  context is POSTed (same allowlist) and compiled. Responses are `no-store`; nothing is stored, logged or cached per person.
* The public compilers take no context (tested), so personal data cannot reach a public asset.
* Honest about unknowns: with no country set, new items show "Eligibility depends on your country, which you have not set"; the page lists
  what is missing. It never claims eligibility ("The provider decides eligibility").
* Sections: changed on your list, closing soon on your list, newly checked for you, keep learning (continue enrolled courses, next course
  on a path for your career goal), recommended actions (at most three, with reasons).

## Cron

`/api/cron/authority/compile` (pg_cron `authority-compile`, 05:25 UTC, migration 0074; `Authorization: Bearer $CRON_SECRET`, 404
otherwise): compiles the current UTC day only, plans, persists through `authority_persist_asset`, records the edition in `today_editions`
(`today_record_edition`), and queues distribution jobs for assets that changed. Idempotent: a re-run plans `skip` or persists `noop`.
`?dry=1` plans without writing. Writes `content_assets` (the M18 `growth_content_assets`) and versions.

## Not done / honest gaps

* `/today`, `/newsroom`, `/newsroom/<slug>`, `/newsroom/feed.xml` and their 404 cases were requested from a local Next dev server (live
  compile branch, no database) and returned the expected content. NOT run: the Supabase-backed read path, the cron routes against a
  hosted project, `/app/today` (neither the signed-in nor the local-only branch) in a browser. The personal API is covered by unit tests.
* No labour-market data exists, so there are no "career signals" beyond the authored framework (stated on the page).
* The edition email rides on the weekly-digest consent; a dedicated "Today" consent kind needs changes in files this workstream does not
  own (see `docs/integration/authority.md`).
