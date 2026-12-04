# Accessible Campus Workbooks: Fix and Hand Off an Event Roster

**M06 proposed replacement for #58, "Web accessibility basics."** Editorial prototype only. Not approved, deployed, or counted as an additional live course. Provisional slug `accessible-campus-workbooks`. Audience: student volunteers and junior operations staff who already know basic spreadsheet editing. Three 25-minute lessons; no paid tool, code, account creation, personal data, or color vision required for the exercises. All three lessons have worked exercises; independent editorial, accessibility and learner review are pending.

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

**Lesson 1 checkpoint.** Keep the repaired file and its aligned revision 1 reading copy. In four lines record the setup, filter and reset result (BW-02 then four IDs), BW-04 cancellation check, and screen-reader tested/not-tested status. Bring this log forward into the final project. If you only have a plain-text reader, complete the alternate practice path in the final rubric.

## Lesson 2: Prove that the same decision survives a change of viewer

**Scenario.** A volunteer can sort the original sheet on a laptop. The desk has an older phone and a keyboard-only reader. They need to answer the same real question: “Is BW-03 safe to travel to now, and what must I check?” They don't need matching shortcut keys or identical announcements. They need the correct decision and a way to recover if the format fails.

**Start (2 min).** Open [clean revision 1 CSV](fixtures/m06-accessible-campus-workbooks/schedule-rev1.csv) as a table in an available spreadsheet viewer. CSV holds rows and headings, not visual or accessibility settings. Verify A1:F5, explicit first-row headings, four IDs, and WAT in the time heading. In a workbook app, mark the first row as table headers where your app supports this. Use the [revision 1 reading copy](fixtures/m06-accessible-campus-workbooks/schedule-rev1.html) as the second viewer if you only have one spreadsheet app.

**Challenge (12 min).** In two available modes, begin before the table. Reach the first data row, locate BW-03, and find the status and action. In the spreadsheet sort or filter only if that viewer exposes those commands; use a browser table-reading shortcut or the visible labels in the reading copy, not a pretend spreadsheet filter. Try BW-04 as a negative control. Make a four-column record: mode/app, task, observed result, what remains untested. If an assistive reader is available, separately record its app/browser/OS pairing and whether it made the column heading or equivalent context clear. Do not assume identical speech across desktop Excel, a browser’s Sheets and phone viewers. Don't say one viewer's pass covers any other. If keyboard, screen reader, or a second viewer isn't available, mark that mode “not tested”; ask a consenting reviewer before making a broader claim.

**Facilitator fault cards (synthetic; alter a copy only).**

| Card | Insert this defect | What the learner should detect and change |
|---|---|---|
| Merged header | Merge E1:F1 or replace both headings with a shared in-cell banner | Decision and action lose independent names. Restore a simple first row with `Status` and `Next action`. |
| Color-only | Leave E4 text blank and use a yellow fill | Fill says nothing in text-only mode. Restore `Pending confirmation` and the explicit action. |
| Misaligned sort | Sort B2:B5 in descending order without the other columns | First time now reads 14:00 against BW-01. Restore source rows and sort A1:F5 as one table. |
| Stale reading copy | Change BW-03's reading copy status to Confirmed but leave workbook unchanged | The two copies contradict. Restore both from the organizer's current revision before sharing. |

**Worked result.** BW-03 at 12:00 WAT has `Pending confirmation`, venue `Not yet announced`, action `Check schedule for venue and confirmation`. The answer is not to assume travel is safe yet. BW-04 is Cancelled regardless of whether Senate Annex appears. Illustrative result format: “Keyboard in my workbook editor: I reached BW-03 and read status/action; independent screen-reader and phone verification not tested.” Replace that example with your actual observation. If a viewer can show cells but cannot identify their headers, record the failure; point users to the reading copy instead of certifying the workbook. If the HTML file wraps on a phone and takes a horizontal action for the table, confirm plain text lets the reader get the same answer without horizontal navigation.

**Feedback.** “I used Tab” is a method, not a result; include the ID, decision, and whether headings made sense. Reading by color even once fails the text-only condition. If both viewers agree but both copies differ from the organizer source, fix the source mismatch instead of accepting a matching pair. Never enter a real student's identity to test a mode.

## Lesson 3: Roll out a change without leaving a stale copy behind

**Scenario.** At 08:15 WAT on 10 December the synthetic organizer confirms BW-03 at Room B and cancels BW-01. The other rows and times stay as they were. Old screenshots and revision 1 still exist on volunteers' phones. You own a handoff, not a messaging campaign. Don't post or send anything for this exercise.

**Build (12 min).** Save a working copy marked `revision 2 · effective 10 Dec 2026 08:15 WAT (07:15 UTC)`. Keep revision 1 intact for comparison but mark it superseded in the release note, not by falsifying its content. Update both changed rows as complete records (venue, status, action). Regenerate or manually check the plain-text copy and include a two-entry change note with the ID and distinguish what changed from what did not. Keep the organizer workbook the authority. Ask a second reader in a classroom only with consent; otherwise self-check and explicitly mark the independent review pending. Time budget: 2 minutes compare, 4 edit, 3 synchronize, 3 inspect.

**Worked result and acceptance.** Compare to [revision 2 CSV](fixtures/m06-accessible-campus-workbooks/schedule-rev2.csv) and [revision 2 plain-text reading copy](fixtures/m06-accessible-campus-workbooks/schedule-rev2.txt). Four IDs in both, two changed IDs exactly. BW-01: Main Library unchanged; Cancelled, Do not attend. BW-03: Room B, Confirmed, Attend as listed. BW-02 and BW-04 unchanged. Confirmed total grows from one to two, cancelled from one to two, pending drops from two to zero. `Main Library + Confirmed` still gives BW-02 only. A reader who only saw revision 1 must learn BW-01 is cancelled and BW-03 is now confirmed; write both in the handoff, with the revision time. If conflict remains or the checker saw only one channel, keep the release unverified and correct before use.

**Feedback.** Updating BW-03’s venue without changing its previous pending action leaves contradictory instructions; fix the whole row. Hiding BW-01 loses the cancellation trace; keep it with status/action. Timestamping the two copies without comparing content isn't synchronization; compare all IDs, times, and actions. Don't write “approved by organizer” just because you played that role; label the exercise fixture and any simulated review as such.

## Final project: assessment and practice path

Submit the revision 2 workbook and plain-text companion, the revision 1 checkpoint log, two-viewer decision log (or an explicit statement of which viewer could not be tested), and the two-ID revision note. Score the workbook submission against the finished artifacts, not against whether a device, a screen reader or a second person was available.

| Criterion | 2 points | 1 point | 0 points |
|---|---|---|---|
| Table structure and complete roster | Six named columns in a single header row, four unique IDs, intact time-to-ID relationships and no merged or blank separator rows | All four records are complete, but one noncritical header or structure fault remains | Missing or duplicated records, broken time-to-ID relationship, or headers not usable |
| Status and action | All four statuses and actions match revision 2 in text, with no invented facts | No wrong decision, but one action is less explicit than the source | A decision depends on color or any status/action is wrong |
| Tested lookup and evidence | Actual BW-02 plus four-row reset and BW-03/BW-04 results; each observation names the viewer/method and any missing second viewer or assistive test is marked | At least one actual decision was checked and untested combinations are disclosed, but some task evidence is missing | Nothing observed, or claims not supported by the log |
| Synchronized handoff | Companion states date, WAT, revision and authority; row facts match; note names BW-01 and BW-03 and the 08:15 WAT / 07:15 UTC effective time | Same current decisions and rows, with one noncritical note/metadata omission | Companion conflicts with the workbook, or revised rows and change note cannot be identified |

Pass the **workbook project** with 7/8 or higher and no critical defect. Critical defects are any wrong go/no-go decision, invented location, sharing real participant details, or fabricated test evidence. Require correction and a new observation before reassessment. One editor and one non-workbook viewer can satisfy the two-viewer practice; never call the workbook screen-reader-tested unless it really was.

**Plain-text practice path.** Submit both revisions as text, name BW-02 as the only confirmed Main Library session in both, distinguish BW-03's pending revision 1 decision from its confirmed revision 2 decision, keep BW-04 cancelled, and document the two changed IDs, date/timezone, authority and effective time. Record the actual lookup in the text viewer. Mark workbook filter/reset, header navigation and untested assistive combinations as not tested. When all of those steps are present and no critical defect remains, record `plain-text practice completed; workbook behavior unverified`. Do not award a workbook-project pass or accessibility sign-off based on that path.

### Reusable packet

The linked CSVs contain synthetic public session facts only, not logins, student identities, formulas, macros, or an installed aid. Use lesson 1’s broken transcription and lesson 2’s fault cards as construction specs; do not distribute misleading originals as usable schedules. The HTML revision 1 reading copy uses an ordinary data table (caption, labeled column headers, row IDs as row headers) and a plain-text equivalent is provided in revision 1 and 2. A CSV cannot preserve native workbook header semantics, focus/navigation behavior, phone fit or protection; those are assessed in the actual environment. No course-grade changes.

## Primary evidence, limits and release gates

- [Microsoft Support, Accessibility best practices with Excel spreadsheets](https://support.microsoft.com/en-us/accessibility/excel/accessibility-best-practices-with-excel-spreadsheets) supports a simple one-row header structure, descriptive names and real assistive checks. Do not assume every Excel edition exposes the same checker or that the check certifies a workbook. The exercise deliberately does not require that checker.
- [W3C, Understanding Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color) informs the no-color-only rule. This does not turn a spreadsheet into a WCAG-certified site or equate product authoring guidance with legal compliance.
- [W3C WAI Tables Tutorial](https://www.w3.org/WAI/tutorials/tables/) supports captions and explicit header relationships in the HTML fallback. It does not establish spreadsheet behavior or conformance.
- Before commissioning: editorial lead confirms curricular distinctness and exact title intent with consented learner interviews and genuine query evidence, not category trends. No topic demand or learner effectiveness claimed here.
- Before publication: review final assets and the three authored lessons, confirm original fixture rights and sources, repeat real editor/keyboard/assistive pairing with an independent consenting reviewer, log low-data fallback and phone findings, have curriculum and accessibility reviewers independently sign off, and confirm learner test evidence. Do not ask a learner to disclose health/disability, use a real member spreadsheet, or record a screen with private data. A keyboard-only exercise or synthetic assessment is not an accessibility cure or a published benchmark.
