# Editorial review only: The honest campaign handoff

**Existing course:** Digital Marketing v1.0.0 · “Tracking, UTM tags and attribution models” (`tracking-utms-and-attribution`) · Optional, 18 minutes. **Do not load, publish, or count as new.** This exercise changes no assessment, completion state, course version, or existing checkpoint.

**Why here:** The existing lesson teaches building UTM links, defining an event, and comparing attribution models. Its current exercise ends at a testable sentence and naming table. This addition gives the learner a handoff that can be audited against a clock, denied analytics consent, failed saves, and reloads. Catalogue slot #21 (“Digital marketing foundations”) remains rejected, not replaced: the 200-title matrix contains Digital Marketing and Growth Marketing, and hypotheses #28 and #93 already cover funnel measurement and consent. Avoid presenting this as a new course.

## Learner brief

Your campus library is piloting a public resource guide. In a two-day test, a newsletter and a public campus noticeboard linked to it. Both cost nothing to distribute. An enthusiastic volunteer says the noticeboard won because it had more clicks. Your job is to leave the next team a measurement sheet and a decision they can repeat. Use the fictional records below; no login, live analytics, survey, or participant details are needed.

1. **Design two external links.** Start at `https://example.org/resource-guide`; give each a stable source, medium, and campaign. Keep the same campaign name on both, but distinguish placements. Do not put names, emails, student numbers, or enrollment attributes in a link or analytics payload. The untagged URL is the one readers should copy from the guide. Pick a naming table a second volunteer can reuse.
2. **Define the outcome.** For this exercise, a start is the first public guide visit in a fictional journey with analytics allowed. An activation means at least one confirmed first save, 0–10 minutes after the start (inclusive). Count at most one per journey; a click, failed save, reload or repeat confirmation is not another activation. Compare only starts whose ten-minute windows have fully elapsed by 10:40; decide what to do with a not-yet-mature journey. Treat the application save separately: denying analytics must not prevent saving. The denied row is a synthetic QA fixture, never a row in a real telemetry export.
3. **Do the handoff.** On paper or in a spreadsheet, assign each row one of: eligible/activated, eligible/not activated, pending, excluded. Report the numerator, denominator, and fraction by placement. Then give one next action and one sentence saying what the comparison cannot establish.

### Practice dataset

All times are the same day, UTC. Fictional case tokens are labels, not instructions to implement visitor identification. Confirmed save times are separated by `|`; blank means no confirmed timestamp. In a real QA session, test consent refusal only in a local or permitted test environment.

```csv
case,placement,analytics_allowed,start_utc,save_timestamps_utc,application_save_state
a01,newsletter,true,10:00,10:02|10:03,confirmed
a02,newsletter,true,10:05,,failed
a03,newsletter,true,10:10,10:25,confirmed
b01,campus_board,true,10:03,10:04,confirmed
b02,campus_board,true,10:07,,none
b03,campus_board,true,10:08,,failed
b04,campus_board,true,10:10,10:11,confirmed
b05,campus_board,true,10:12,,none
b06,campus_board,true,10:17,10:19,confirmed
b07,campus_board,true,10:32,10:35,confirmed
c01,campus_board,false,10:05,10:07,confirmed
```

**Color-independent decision aid (keep this text when previewing on mobile):** First ask whether analytics is allowed. If not, exclude the journey from analytics but preserve the save workflow. If allowed, ask whether ten minutes have elapsed. If not, mark the result pending. If the window has elapsed, count the start once; then mark it activated only if a confirmed save is inside the window. Ending a journey and opening it again must not create a second count from the same fictional case.

### Suggested answer after the learner attempts it

- `https://example.org/resource-guide?utm_source=library-newsletter&utm_medium=email&utm_campaign=resource-guide-pilot`
- `https://example.org/resource-guide?utm_source=campus-noticeboard&utm_medium=referral&utm_campaign=resource-guide-pilot`
- Newsletter: a01 activated (repeat ignored), a02 did not activate (failure), a03 did not activate (15 minutes). **1/3 (33.3%)**. Noticeboard: b01, b04, b06 activated; b02, b03, b05 did not. **3/6 (50.0%)**. b07 remains pending even though a save is already visible; counting only early successes would bias the immature cohort. c01 is excluded from both counts; it still saved successfully in the exercise.
- Example decision: Repeat both placements with the same guide, window, and QA before prioritizing one. These are tiny, consent-observable, self-selected groups, not randomized experiments; the fractions neither establish causation nor represent every visitor.

### Review rubric (8 points; feedback, not course credit)

| Check | Points | Feedback |
|---|---:|---|
| Two reproducible public placement links, one cohort-level campaign, no personal data; sharing link is clean | 2 | Rebuild with an allowlist of placement labels. Never use applicant identities as labels. |
| Defines durable confirmation, unique journey, and same ten-minute window before looking at totals | 2 | A click and a failed save are not a completed action. Mark b07 pending before judging its outcome. |
| Correct fractions and handling of a01 repeat, a02 failure, a03 late, b07 pending, c01 refusal | 2 | Reconcile the row statuses against the original cases; do not treat unknown consent-observable activity as zero. |
| Next action is testable; makes no causal or whole-audience claim | 2 | Separate the channel observation from the experiment decision. |

Pass-for-practice suggestion: at least 6/8, including both privacy/link points; never turn this into an automated course checkpoint without separate editorial and product review.

## Evidence and handoff

- [Google Analytics: campaign URL parameters](https://support.google.com/analytics/answer/10917952) supports tagging external campaign destinations, not treating attribution as proof. The exercise uses three parameters to teach the core distinction; production deployments should follow the analytics provider’s current parameter requirements.
- [Google Analytics: avoid sending personal information](https://support.google.com/analytics/answer/6366371) supports excluding identifiable values from URL and campaign fields. The exercise's consent, clock, and dedup rules are explicitly scenario assumptions, not legal or provider guarantees.
- Original synthetic exercise, no learner rows or external media copied. Totals were independently recomputed from the published-in-this-note fixture: eligible iff analytics allowed and start no later than 10:30; confirmed activation iff at least one timestamp is within that case’s inclusive window. This is fixture arithmetic, not learning impact measurement.
- Reviewer still needed: confirm jurisdiction-appropriate language, try the exercise as a learner without analyst tooling, check screen-reader order and the table at 360px, and agree on author credit. Only after approval should a same-version, guarded, non-graded preview be implemented. No learner tested or content approved in this authoring pass.
