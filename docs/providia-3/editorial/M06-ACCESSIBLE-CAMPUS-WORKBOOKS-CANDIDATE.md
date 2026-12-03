# Accessible Campus Workbooks: Fix and Hand Off an Event Roster

**M06 proposed replacement for #58, "Web accessibility basics."** Editorial prototype only. Not approved, deployed, or counted as an additional live course. Provisional slug `accessible-campus-workbooks`. Audience: student volunteers and junior operations staff who already know basic spreadsheet editing. Three 25-minute lessons; no paid tool, code, account creation, personal data, or color vision required for the exercises. This draft fully authors lesson 1; lessons 2 and 3 are outlines until commissioning.

## Narrow outcome and duplication check

Learners repair a workbook that has to work as a sortable/filterable data grid, then verify one teammate's ability to locate and interpret a session using keyboard or assistive reading. The portfolio artifact is the workbook, a plain-text agenda fallback, and a test log that distinguishes results from untested behavior. The supplied fixture is a synthetic public session schedule, never an attendee database.

Compared the complete 200 slug/title rows from `content/courses/_matrix/matrix.json` at `38fae51785c40ec603ef84288e5bf04379603ef5`. Read the source summaries, objectives, and projects below at the same revision:

| Neighbor | Its core artifact | This candidate's nonoverlap |
|---|---|---|
| #118 Web Accessibility | Accessible HTML/CSS/JS event-booking experience and browser audit | No website, form submission, HTML, or ARIA. The learner repairs and proves a spreadsheet grid/read path. |
| #138 Accessibility Design | Annotated redesign of a product booking flow | No design prototype, interaction specification, or web conformance claim. Test the workbook in its actual viewer. |
| #86 AI Spreadsheet Automation | Auditable classification/writeback pipeline | No model, scripts, schema cleaning pipeline, or automated writeback. Aim is low-friction human table traversal and obvious meaning. |
| #76 Document AI | Invoice extraction/validation evaluation report | No OCR or extraction. Every learner operates a supplied data grid. |

Also screened all 100 hypotheses. #11–15 teach spreadsheet fundamentals, formulas, dashboards, collaboration or cleaning; #47 concerns interface design; #99 concerns document/PDF workflows. Do not add spreadsheet product basics as a module; they are prerequisites/examples only. This comparison substantiates a distinct learning task, not market demand or acceptance.

## Lesson 1: Stop making readers decode the roster

**Scenario.** The fictional Bridgewater Skills Society is running a free campus clinic. Its coordinator made a colorful spreadsheet screenshot to tell three desk volunteers where to go. One volunteer sees the schedule with magnification and uses keyboard navigation. Another has an older phone and can only open plain text. The club has consent to publish the session schedule only. Your job is to retain all four public sessions, preserve uncertainty, and let either person answer “What is the first confirmed Main Library session, and can I attend the 14:00 slot?”

**Key distinction.** A person can recognize a heading in a screenshot by sight and still be unable to associate it with any spreadsheet column. Structured headers and uninterrupted rows help readers navigate the underlying data; text labels preserve meaning without color; a fallback is useful only if it says the same thing. A colored pill may remain as a secondary cue. Do not insert blank separator rows, merge data cells, or put explanatory notes between records. These are product authoring choices, not a promise that every screen reader behaves identically.

**Broken workbook transcription.** Session dates are all 10 December 2026, in WAT (UTC+1). Existing editor says yellow means "Pending confirmation", green means "Confirmed", and red means "Cancelled". The original has a merged time banner instead of headers, a blank separator before the third session, and the date/time/venue notes spread between cells. A caption saying “green and yellow may attend” was written before the cancellation update and is not the current rule. Current policy: confirmed can attend; pending must check the official schedule before travel; cancelled must not attend.

| ID | Time | Session | Venue shown | Color |
|---|---|---|---|---|
| BW-01 | 09:00 | Portfolio Mini Clinic | Main Library | yellow |
| BW-02 | 10:30 | Interview Practice | Main Library | green |
| BW-03 | 12:00 | CV Review | Not yet announced | yellow |
| BW-04 | 14:00 | First Project Demo | Senate Annex | red |

**Build (12 min).**
1. In a new workbook, give the sheet the name “Clinic schedule”. Put the header row at A1, with six explicit headings: Session ID, Starts (WAT), Session, Venue, Status, Next action. Use a single header row for the entire A1:F5 table. Put the date context in the file title and plain-text heading. Do not let the spreadsheet interpret a time or timezone silently: format column B consistently as 24-hour time; specify WAT in the header and fallback.
2. Fill the four data rows. Retain the unknown venue as “Not yet announced”. Enter each status in text and write one corresponding action. Use one data row per ID. Optional color may supplement the labels but cannot replace them. Make the text visible without requiring column hover or a color legend.
3. Sort the **whole table** earliest first, or confirm it already sorts. Filter to `Venue = Main Library` and `Status = Confirmed` from the table headers. Verify the only remaining ID is BW-02. Clear the filters and check that 4 IDs return. Do not sort the time column in isolation.
4. Tab or arrow through the workbook using the viewer's native navigation, with focus starting at A1. Starting from the Status header, locate BW-04 and record its status and action. If a screen reader is available, repeat in the actual tool and record what it announces for a header and one data cell, plus the app/device pairing. If unavailable, record “screen reader not tested”; a keyboard check is not a screen reader result.
5. Write a same-version, low-data plain-text handoff with date/timezone, all four rows and all four actions. Label which copy is authoritative and how someone should confirm pending or recently changed sessions; do not make up a URL, contact, accessibility rating, or campus office. This scenario’s shared organizer copy is authoritative. Don't publish or collect signatures for the exercise.

### Reveal: one accepted fix

| Session ID | Starts (WAT) | Session | Venue | Status | Next action |
|---|---|---|---|---|---|
| BW-01 | 09:00 | Portfolio Mini Clinic | Main Library | Pending confirmation | Check current schedule before travel |
| BW-02 | 10:30 | Interview Practice | Main Library | Confirmed | Attend as listed |
| BW-03 | 12:00 | CV Review | Not yet announced | Pending confirmation | Check schedule for venue and confirmation |
| BW-04 | 14:00 | First Project Demo | Senate Annex | Cancelled | Do not attend |

Plain-text excerpt: “10 December 2026, West Africa Time (UTC+1), workbook revision 1. 10:30, BW-02, Interview Practice, Main Library. Confirmed: attend as listed. 14:00, BW-04, First Project Demo, Senate Annex. Cancelled: do not attend.” Learners must include the other two rows in their own fallback. The only confirmed Main Library answer is BW-02; BW-04 should not be attended even though its venue is known.

### Targeted feedback

- **Only color changed:** Repair E2:E5 using status words. Test with formatting removed; a reader should still know what to do.
- **Filtered answer returns BW-01 too:** “Main Library” is necessary but not enough. Add the Confirmed filter. Pending is neither confirmed nor cancelled.
- **BW-03 has a guessed location:** Restore “Not yet announced” and an action that names what to confirm. An unknown is a state, not a missing row.
- **Keyboard evidence says “tested accessibility”:** Record the exact viewer, task and observed result. Separately identify untested screen-reader and mobile combinations.
- **Plain-text copy disagrees:** Compare IDs and actions in both versions before weakening either channel; mark the organizer workbook authoritative.

## Course project scoring

Submit the repaired file, aligned plain-text version, plus a 4-line test log: setup, filter check (expect BW-02 and then four IDs restored), cancellation check, and screen reader tested/not-tested statement. Score from 0–2 in each category: (1) semantic headers/uninterrupted complete data, (2) honest text status and actionable uncertainty, (3) checked lookup including typed input or keystrokes and actual observed result, (4) synchronized fallback with date/timezone. Pass at 7/8 with no critical defect. Critical defects: wrong confirm/cancel action, silently guessed location, published real participant details, or fabricated test evidence. Require a correction and fresh result, never just a point penalty. A person using only a phone may submit a plain-text repair and describe what still must be checked in a workbook; record this as equivalent learning practice, not evidence a workbook UI passed.

## Place in the three-lesson course

1. Rebuild a visual schedule into a readable grid (above).
2. Future draft: two viewers, same decisions. Create an app-specific keyboard and assistive-reading checklist using four negative fixtures: merged headers, color-only status, inconsistent sort and stale text fallback. Assess application, not shortcut memorization.
3. Future draft: versioned handover. Pair with a second synthetic club roster and one policy change. Produce a synchronised release and log an actual independent verification without recording who has a disability.

## Primary evidence, limits and release gates

- [Microsoft Support, Accessibility best practices with Excel spreadsheets](https://support.microsoft.com/en-us/accessibility/excel/accessibility-best-practices-with-excel-spreadsheets) supports a simple one-row header structure, descriptive names and real assistive checks. Do not assume every Excel edition exposes the same checker or that the check certifies a workbook. The exercise deliberately does not require that checker.
- [W3C, Understanding Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color) informs the no-color-only rule. This does not turn a spreadsheet into a WCAG-certified site or equate product authoring guidance with legal compliance.
- Before authoring the remainder: editorial lead confirms curricular distinctness and exact title intent with consented learner interviews and genuine query evidence, not category trends. No topic demand or learner effectiveness claimed here.
- Before publication: commission the remaining lessons/assets, confirm original fixture rights and sources, repeat real editor/keyboard/assistive pairing with an independent consenting reviewer, log low-data fallback and phone findings, have curriculum and accessibility reviewers independently sign off, and confirm learner test evidence. Do not ask a learner to disclose health/disability, use a real member spreadsheet, or record a screen with private data. A keyboard-only exercise or synthetic assessment is not an accessibility cure or a published benchmark.
