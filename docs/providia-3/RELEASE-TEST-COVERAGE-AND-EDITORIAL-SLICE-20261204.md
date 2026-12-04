# December 4 release checkpoint: exact coverage and a bounded editorial option

**Do not merge or deploy the full draft.** PR #42 was tested against production base `abfd04908cbb0bb26f54f30a75e99648efdb21ee` and draft head `4ea6816780b471f154ea59ddbae7589706fe5a4d`. Its [combined run](https://github.com/VictorCyberDev/Providia-/actions/runs/47264461764/job/144811587490) tested GitHub's merge snapshot and reported 3,151 passed, 46 skipped, no retry/flaky summary. The [disposable database run](https://github.com/VictorCyberDev/Providia-/actions/runs/47264461757/job/144811587232) rehearsed signup authority on an isolated database, applied the M3 range on a dependency mirror, and passed final schema invariants. It did not test hosted providers or change production.

## What the 46 skips actually mean

The table matches Playwright reporter records by exact test path and title to a passing run in the other project, not just by totals. Counts are instances.

| Check | Skipped | Same title passed in suite | What remains at this snapshot |
| --- | ---: | ---: | --- |
| Sitemap/findability server-output suite | 5 | 5 | Desktop carries the explicitly single-project assertions. No production index checks. |
| Print to PDF | 1 | 1 | Explicit desktop print scope. |
| Twin Home and workspace navigation | 17 | 17 | Desktop project runs its own desktop and phone viewport variations. A desktop browser with phone sizing is not a separate mobile-browser result. |
| Authority SQL export | 1 | 0 | Run exact compiler with its isolated SQL rehearsal, not any live distribution route. |
| Control Room SQL-to-UI contract | 3 | 0 | Real disposable migrations plus contract fixtures and PII suppression; separate from narrower M3 database job. |
| Mastery wrong-answer tests | 2 | 0 | Reviewer-only lesson items have no independent machine checks. This is not a rubric review. |
| Strict course matrix | 1 | 0 | Earlier structural strict run is evidence for its own exact head, not a new strict pass here. |
| AI Lecturer/checkpoints accessibility harness | 10 | 0 | Earlier isolated project covered the five titles in both projects on a different head. Exact release-host accessibility/provider path remains unproven. |
| Source change/scam provenance detail | 4 | 0 | CI catalogue supplies neither matching changed nor warning fixture in both projects. |
| Scholarship detail official link and signup | 2 | 0 | App workflow has no runtime catalogue configured. Previous disposable catalogue rehearsal is separate, not an observed production journey. |
| **Totals** | **46** | **23** | **23 do not have a passing instance of the same test in this combined run.** |

The 320px visible Search and native public scholarship lesson both passed desktop and mobile on the current draft. The seven-tool MCP gate, exact Commonwealth cutoff plus application steps and DB signup rehearsal are independently traceable in these logs. Avoid treating skipped cases or fixtures as live-user evidence.

## Optional narrower package if the owner prioritizes early improvements

Compare a **fresh branch from verified live base**, not an arbitrary partial merge of #42. A feasible trial is exactly three existing course data paths:

- `content/courses/behavioral-interviews.json`: one lesson gains an explanation and worked example and revises optional practice.
- `content/courses/negotiation.json`: one lesson corrects arithmetic in a worked example and optional practice.
- `content/courses/scholarship-application-mastery.json`: one lesson expands its final worked audit and optional self-check.

Deep parsed compare of live git blobs against draft: respectively 5, 10 and 6 changed leaf/subtree paths, confined to the cited lessons' explanatory or optional worked-example/practice fields. All three retain version 1.0.0, all 36 lesson identities, every checkpoint and all graded/completion fields. The production schema already permits an optional worked example of at least three steps. Direct read-only live HTTP checks returned self-resolving 200 with native H1, practice and checkpoint for [Behavioral Interviews](https://providia.app/learn/behavioral-interviews/results-and-reflection), [Negotiation](https://providia.app/learn/negotiation/concessions-and-packages) and [Scholarship Application Mastery](https://providia.app/learn/scholarship-application-mastery/final-audit-and-submission). Existing live Negotiation and Scholarship lessons already render worked examples. These observations verify the old public routes, **not** that new text is live.

Test the existing release base plus only these three data paths: base parser and course audit, production build, public no-script desktop and mobile H1 and self-check, same-version signed-in progress preservation on disposable data, and a no-database-change rollback to base. **Isolated course-data preflight passed.** The original production `src/domain/learn/course.ts` and its 200-entry matrix parsed both sets of blobs using lockfile-pinned Zod 4.6.7 (tarball integrity verified), then audited each candidate independently and all three as a set under local Node 24.22.3. No structural or cross-course errors across these three candidates; 36 lessons and 108 checkpoint items retained. A deep equality check after stripping only explanation, exercise and worked-example fields passed for all three. Registry and strict validation of all 200 courses, the production-base Next.js build, runtime/browser check, live learner progress and deployment were not run. Neither this branch nor the data-only candidate was deployed here. Do not bundle the full PublicHeader into this option: its Currency component has a different blob and the full draft test does not prove compatibility with the live Header dependency set. A separately tested public-only amendment could follow. Keep 0140/0141, auth, billing, sitemap, programme imports and hosted provider changes out of this candidate.

The full M00–M15 release still needs distinct hosted Google OAuth, SMTP, payment test mode, rollback, migration verification and a safe release decision. This option is a way to test a small version of the work independently, not an approval to skip those gates or switch the production branch. No paid resources, other services, live DB writes, default branch changes or outside submissions were made.
