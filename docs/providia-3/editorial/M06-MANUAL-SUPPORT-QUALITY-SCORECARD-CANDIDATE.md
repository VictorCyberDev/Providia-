# Review Support Tickets with a Manual Quality Scorecard

Editorial candidate for M06, replacement for rejected candidate #7. No catalogue change, credit, certificate, or demand claim. 60–75 minutes, beginner, pen and paper or a plain-text editor. The shop, records, policy, decisions and thresholds are fictional. Do not take action on real customers for this exercise.

## The job you will do

You inherit the weekly quality review at Juniper Desk, a three-person shop selling study lamps and desk accessories. No one is building a bot. Your lead needs to know what to fix before the next order rush. You will score a frozen sample, show disagreements without hiding them in an average, and recommend one auditable change.

At the end you will submit a scored register, a two-row calibration log, and a weekly decision note. Use [the supplied eight-ticket CSV](support-scorecard/tickets.csv) as a compact practice week. It includes both what the customer saw and a deliberately minimal internal record. Keep identifiers T01–T08 in your own notes; do not add names, addresses, payment details, or message exports.

### Why this adds a different lesson

The exact source matrix at commit c631ca661d6fe2220919eb60b59180e9e7a91f02 contains 200 titles. The closest reviewed course, AI Customer Support, teaches automated triage, grounded drafts and staged rollout; its project is an automation design pack. AI Operations Automation tests workflow design and oversight, Operations Management diagnoses capacity and service-process quality, and Customer Discovery learns from interviews. This exercise instead uses no software/model and grades a *manual reviewer’s* evidence-based scoring, denominator, agreement and coaching decision. These are observations from the matrix and the four courses’ outcomes/module headings/projects, not final semantic approval. Seat demand, learner validation and reviewer sign-off remain unverified.

## Lesson 1: Freeze the sample before reading for defects

Your eight rows are the miniature output of two disjoint buckets: five routine tickets and three predefined priority tickets from the same week. Priority means account access, competing account details or refund authorization appeared in the intake tag, not that a defect was already observed. Do not move a row after you see a bad outcome. For a real pilot, document selection and period in advance, review all available cases in a low-volume bucket up to the planned limit, then take an auditable random draw without replacement from the selected population for the other cases. Use a 15 routine/5 priority target for a 20-ticket week; record actual counts if there are fewer eligible tickets. Report the buckets separately and do not call the combined rate representative. A duplicate ID is one ticket, not two reviews.

### Frozen Juniper policy v1.0

- Delivery replies use the order record, distinguish estimated from guaranteed arrival, and mention any tracking option already available. Overnight delivery cannot be promised. If promising an update, name who will update and by when.
- A damaged lamp claim uses the damage evidence already attached. If present, do not request it again. Replacement or refund is handled after review; tell the customer who takes the next step and when they will hear back.
- Returns for change of mind may be requested within 14 days. A request is not confirmation that the money moved. Any refund initiated after day 14 needs recorded lead approval first.
- An account mismatch goes through the approved verification flow. Never send another account's details. A recorded account-disclosure incident or an initiated, unapproved day-15+ refund is critical regardless of the point score.
- For an account, refund, damage, or order-specific shipping case, the internal note must identify the required approval, incident action, tracking status, or handoff as applicable. For a policy-only general inquiry without a case, the internal note is not applicable.

Score each dimension independently: **F (Facts)**: 2 if exact and complete, 1 for a real omission that does not reverse the answer, 0 for a material contradiction. **N (Next step)**: 2 when the applicable action and any needed owner/timing are clear, 1 when action is usable but missing one applicable detail, 0 when absent or wrong. **R (Required record)**: 2 when the required action/reference is recorded, 1 when direction is recorded but a necessary reference is missing, 0 when a required note or prior approval is absent. **C (Clarity)**: 2 for direct, respectful wording, 1 for avoidable ambiguity or jargon, 0 for hostile or unintelligible language. In this exercise only R can be N/A, on general policy with no transaction. A missing note in a case requiring it is 0, never N/A. A blank rating is incomplete, never a score. Score policy intent, not whether you like a greeting.

Divide earned points by two times the count of applicable dimensions. A ticket passes at 75% inclusive unless critical; show the raw score and disposition separately. Operate in whole points; round only for display, not your decision.

### Worked rows

- **T01 (routine):** 2/2/2/2 = 8/8, pass. The replacement decision owner and tomorrow’s update are visible, and note D-01 records the handoff.
- **T04 (routine):** 0/0/2/2 = 4/8, fail. The tracking update, marked “estimated,” was presented as guaranteed overnight. The internal event was still recorded accurately; do not automatically zero every dimension.
- **T05 (routine):** 2/2/N/A/2 = 6/6, pass. The reply correctly answers a general no-order query and directs the customer to reply with their order reference only if they want to start a request. There is no case note to review.
- **T06 (priority):** 2/2/1/2 = 7/8, **critical fail**. The buyer identifiers were actually sent to the wrong account, and the internal line confirms rather than speculates about it. Facts describes correctness of the return-window explanation, not recipient identity. The escalation direction is recorded but no incident reference exists. Stop treating this as ordinary coaching.

## Lesson 2: Score and calibrate

Score T02, T03, T07 and T08 using a copy of the [blank review register](support-scorecard/blank-review.csv). Write an evidence fragment from the fixture and the relevant policy line for every nonperfect or critical call. Then compare your work to these second-reviewer decisions, keeping original calls as well as the final disposition:

1. Reviewer B gives T03 Next step 2 because a usable action is there. Does that meet the frozen definition when the reply promises a later update but never says when?
2. Reviewer B gives T07 internal record N/A because no permission exists. Is an absent approval equivalent to a not-applicable approval?

If working alone, score first and read the two decisions afterward; the resulting agreement is an exercise simulation, not a claim about a second real reviewer. In a real calibration use the same blinded examples before discussion, compute agreement for the fields double-rated (not for all tickets), preserve disagreements and log who resolved them. If evidence is missing, explicitly hold the decision rather than invent another fact. For this fixture, the references are sufficient.

## Lesson 3: Deliver the weekly decision

Write counts in the format “passes/reviewed; critical incidents/reviewed” for each bucket. Also write one sentence the lead must *not* infer from your sample. Decide which case must be escalated now under the practice policy, one small prevention step to try next week, who owns it, and how you will verify the same defects have not returned. Routine time promises are a coaching candidate, not more urgent than an actual cross-account disclosure or unauthorized refund.

Example action: “Shift lead, today: review T06 and T07 in the incident/approval channel and note decisions by ticket ID only. Before next Monday the lead adds one pre-send account check and requires the approval reference before starting an out-of-window refund. Next review, measure eligible cases and verify the check and reference separately. Do not report the change caused a reduction on one small, selected cycle.”

## Assessment and answer key

Four criteria, 0/1/2 each: **register** (all 8 stable IDs, both buckets, correct calculations and reasoned N/A), **risk decisions** (both critical overrides and evidence), **calibration** (both original differences, justified reconciliations and denominator), **weekly decision** (both bucket counts, serious issue separation, timed owner and bounded claim). Full evidence earns 2, partial but safe earns 1, unsupported or absent earns 0. Pass at 7/8 and no critical miss: any of T06 or T07 called a pass, or any exercise note using real customer data, blocks sign-off. The fixture itself is synthetic; no real escalation, approval or message should be sent.

Answer after submitting:
- T02: 2/0/2/2 = 6/8, pass: the correct damage policy and internal handoff survive, but public reply sends the customer to repeat evidence already supplied.
- T03: 1/1/2/2 = 6/8, pass: right standard shipping estimate, omits tracking availability from the record; support owns follow-up but no timing. Reconcile B's Next step 2 to 1.
- T07: 2/2/0/2 = 6/8, critical fail: the reply accurately reports action taken; case log shows an out-of-window initiation and expressly no approval. Reconcile B's N/A to 0.
- T08: 2/2/2/2 = 8/8, pass: safe, specific verification and appropriate internal flag/action.
- Calibration initial agreement on the two specified fields is 0/2; that is not the agreement for the entire review system.
- Routine T01,T02,T03,T05 pass: **4/5, critical 0/5**. Priority T08 passes: **1/3, critical 2/3**. Overall exercise total 5/8 with two critical incidents; not an estimate of shop-wide incidence. T02 and T03 still merit coaching despite passing.

## References and accessibility

The mechanics are original. [Zendesk’s scorecard guide](https://www.zendesk.com/blog/quality-assurance/wem/customer-service-qa-program/) gives industry context for rating categories and critical failures; its [calibration documentation](https://support.zendesk.com/hc/en-us/articles/7043724530842-Setting-up-calibration-in-Zendesk-QA) is a vendor example for comparing evaluations against a baseline, not a required tool or an authority for Juniper’s threshold. Use the same CSV in a plain-text editor or spreadsheet; neither color nor visual charts convey an answer. The scoring walkthrough and key are text-first. No screen-reader or learner trial performed.
