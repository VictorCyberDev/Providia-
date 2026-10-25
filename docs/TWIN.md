# Career Twin, Mission Control and the app's information architecture (M17)

The Twin is the **orchestration layer**: one explainable picture of where a learner is now, where they want to go, what has been proven, what is still unknown, what is missing, the one next action, what changed recently and which opportunities currently fit. It owns no facts and stores nothing. It is deterministic: not a persona, not a psychological model, no inference of protected traits, and never a hiring or selection probability.

## Layers

| Layer | Path | Role |
| --- | --- | --- |
| Pure assembler | `src/domain/twin/` | `assembleTwin(input) -> TwinState`. No clock, network, storage or model. Tested. |
| Server loaders | `src/lib/twin/server.ts` | One learner's read models, identified only from the session. |
| Input builder | `src/lib/twin/input.ts` | Joins the server payload with saved items, applications, vault and profile on the learner's device. Pure. |
| UI | `src/components/twin/`, `src/components/home/HomeView.tsx`, `src/app/app/page.tsx`, `src/app/app/twin/page.tsx` | Mission Control (Home) and the Twin page. |
| Projection | migration `0092_twin_events.sql` | `twin_events` view, `security_invoker`, stores nothing. |

The Twin runs in the browser for the same reason the Launch page matches in the browser: saved items, applications, the vault and the profile live on the learner's device. The server sends only that learner's own read models (or public catalogue data); the browser joins and assembles. Nothing is sent back.

### Inputs (all already computed by their modules)

Career diagnosis and snapshot delta (`summarizeCareerState`), the evidence ledger (`loadEvidence`), Learn progress and resume points (`courseProgress`, `resumeTarget`), interview practice state, the Launch combined next best action (`nextBestLaunchAction`, which itself wraps the career `nextBestAction` and the Application OS plan), the funding intelligence rule (the home page's `nextBestActionDetailed`, M7 `assessOpportunity`), matched opportunities (M7 priority for funding, the Launch matcher for careers, never blended), applications, saved items, retention notices, and recent event rows.

### Sections

Each `TwinSection` carries `title`, `availability`, `source {module, label, asOf}` and a one-sentence `why`.

`availability`: `known`, `empty` (loaded, honestly nothing yet), `partial` (incomplete, says so), `unavailable` (could not be determined here: signed out, accounts off, a failed read, or a fact the learner has not given). **Unknown stays unknown:** an unloaded read model is never rendered as "nothing there".

Sections: journey (Find, Understand, Qualify, Prepare, Learn, Prove, Apply, Advance), profile, goal and readiness, gaps, proof (assessed or higher, claims listed as claims), learning, opportunities that fit, applications, deadlines, interviews, unknowns, what changed, Providia Today, next.

## The next action: cross-module precedence

The Twin does **not** reimplement module rules. Career/launch actions come from `src/domain/launch/nba.ts` (which uses `src/domain/career/diagnosis.ts`); funding actions from the M7 layer; learning from Learn's resume target. The Twin adds only the order between modules (`PRECEDENCE` in `src/domain/twin/actions.ts`, tested in `tests/unit/twin-precedence.spec.ts`). Lower tier first; within a tier: urgent first, then the nearest **stated** deadline (an unstated one sorts last, never "far away"), then module order (launch, funding, learn, career, profile), then the module's own order, then id.

| Tier | Id | Meaning |
| --- | --- | --- |
| 0 | deadline-critical | A started application's step due within its usual lead time (the module's own `urgent` flag), or any step a module marks urgent |
| 1 | blocking | Missing profile facts that stop matching, facts needed to check eligibility for something saved, a prerequisite skill that unlocks a saved opportunity |
| 2 | in-flight | Next step of an application already started; interview practice after submitting |
| 3 | ready-to-apply | Qualified and not started, or saved and startable; or "ready for your goal role: look for openings" |
| 4 | getting-qualified | The skill step that unlocks a saved or almost-qualified opportunity |
| 5 | learning | A course already in progress, resumed where the learner left off |
| 6 | goal | The gap to the primary goal, or choosing a goal |
| 7 | explore | Interview practice, save something to plan against |
| 8 | check-source | A fact the official source does not state |

Mapping from Launch tiers: 0 to 0; `finish_prerequisite` with tier up to 4 to 1; 1 and 2 to 2; 3 to 3; 4 to 4; 5 to 6; 6 to 7; 7 to 8. A Launch course action for a course already in progress moves up to 5. Funding: urgent to 0; `complete-profile` to 1; started application steps to 2; startable to 3; `explore` to 7; unconfirmed requirement without an application to 8; `track-application` and `find-other` are information, not actions. Choosing a goal links to `/app/career` (the Launch module's own link points at Learn, which has no role chooser).

One primary plus up to six queued actions; `considered` counts distinct candidates ("1 of N"). No candidate: an honest idle sentence.

## What changed

`deriveChanges` (`src/domain/twin/changes.ts`) uses only recorded timestamps: `twin_events` rows (evidence recorded, lessons passed grouped per course, course started and completed, interviews completed), the career snapshot delta (a first snapshot is not a change), application start and submit dates, and the retention lifecycle's deadline and system notices (match and nudge notices are suggestions, not changes). Window 14 days; future timestamps and bad dates are ignored; newest first, deduplicated, capped at 8. Nothing recorded: nothing said (Home omits the section; the Twin page states the fact once).

## Privacy and IDOR

`loadTwinPayload()` takes **no input**. The learner id comes only from the Supabase session (`currentLearner`); no URL, query or header selects whose Twin it is. `loadTwinFor(userId, deps)` passes that one id to every reader and every service-role query filters by it (`tests/unit/twin-privacy.spec.ts` asserts the id each reader receives and scans the source). Signed out, accounts off or a failed read returns a payload with no personal fields. The `twin_events` view is `security_invoker` with own-row RLS beneath it (`tests/sql/twin-events.sql`). No hiring probability: sentences may mention hiring only to deny it (asserted in the assembler tests).

## Navigation: decision and reasons

Five tabs: **Home, Explore, Learn, Career, Me.**

- Seven destinations compete for five phone slots (Home, Explore, Learn, Career, Applications, Vault, Me). The tabs follow the journey's verbs: Explore = Find, Learn = Learn, Career = Understand, Qualify, Prove and Advance (goal, Career launch, Proof, interview practice), Home = Prepare and Apply (Mission Control), Me = settings.
- **Applications, Letters, Vault and Passport move under Home**, not because they matter less but because Home now shows their state (applications with readiness, deadlines, what you hold) and links to each. They are "what you have and do", which is the workspace Home orchestrates. A learner using funding daily reaches Applications in two taps (Home, Applications) or one click on desktop, where the sidebar has a second group: Applications, Vault, Passport, Today, Career Twin.
- Rejected: keeping Funding and Vault as tabs (Learn and Career would have no slot, and they are new first-class surfaces); a "More" tab (hides the product behind a menu); making Today a tab (it is a read, not a destination; it lives under Explore, with a Home teaser).
- **Every surface is within two taps** (`APP_ROUTES` in `src/components/shell/nav.ts`): tabs are one; everything else is a link in Home's "Your workspace" list (always visible) or the header bell, or a link on the Me page. Proved by `tests/unit/twin-nav.spec.ts` (manifest, path-segment active matching, every folder under `src/app/app` belongs to a tab) and `tests/twin-home.spec.ts` (the links are on the page at 375px and desktop).
- Active state is decided by one function (`tabOf`): matching is by path segment (`/app/learn` matches its children, never `/app/learning`). The desktop sidebar highlights the most specific item (`sidebarActive`).

Public header and footer: Scholarships, Opportunities, Learn, Careers, Today, Pricing; menu and footer add Newsroom, Partners, Get the app and more. Links to Opportunities, Learn and Careers use the discovery live switch (`DISCOVERY_ENTITIES`), so a link appears only when that page type is live.

## Home: what moved

Mission Control replaces the old Home layout. Kept: the install and trial cards, the M7 Radar card, "Picked for you" (now "Opportunities that fit", same M7 priority, same shared-element transition), "Coming up" and the nearest-deadline focus (now Deadlines, with urgency chips), profile strength nudge, saved items and deadlines, routines (Your workspace), reminders (the bell), the greeting. Removed: the separate "finish profile" card (the blocking next step says it), and the first-load focus tile (the next-step card and deadlines cover it). `nextBestAction` in `src/components/home/derive.ts` keeps its behaviour; it now delegates to `nextBestActionDetailed`, which also returns kind, urgency and days so the Twin can rank it.

## Not done / known gaps

- The Twin does not cache or persist anything; every visit recomputes (cheap, pure). Home streams the server read behind a skeleton.
- Today's teaser shows the public edition's counts, not the personalised edition (that stays on `/app/today`).
- Learning progress is shown for the current version of each course only (progress is never carried across versions); at most six courses are read.
- Mastery review states (a submission awaiting a reviewer) are not yet a separate Twin input; accepted work reaches the Twin through the evidence ledger.
- `next.config.ts` needs file tracing for `/app` and `/app/twin` (see `docs/integration/twin.md`).
