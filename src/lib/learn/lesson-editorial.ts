/** Display-only copy for three reviewed lesson corrections.
 * Never feed this projection to course snapshots, grading, enrollment or certificates.
 * When a course version changes, show the approved source version until reviewed again.
 */
type LessonPresentation = {
  explanation: string;
  exercise: { prompt: string; guidance: string; selfCheck: string };
  workedExample?: { title: string; steps: string[] };
};
type Correction = Partial<LessonPresentation> & { version: string; id: string };
const corrections: Record<string, Correction | undefined> = {
  "behavioral-interviews": {
    "version": "1.0.0",
    "id": "results-and-reflection",
    "explanation": "The result is where many answers fade out. Candidates feel unsure about what counts, and either inflate the outcome or leave it out. A useful way to think about results is as **evidence of effect**, in descending order of strength: a verified measurement, a reliable observation, feedback from a named kind of person, and a plain statement of what changed.\n\nA **verified measurement** is a number you can source: hours saved per week, errors per month, sign-ups, budget variance. Use it if you know it and could say where it came from. A **reliable observation** is a before-and-after you saw directly: \"double bookings stopped for the five weeks I tracked it\". **Feedback** is what someone said or did in response: \"my supervisor asked me to run the next two surveys\". A **plain statement** simply says what happened. When none of these is strong, say what you know and mark what you do not. \"I do not know the exact effect, but the complaints stopped reaching me\" is better than a made-up percentage.\n\nResults do not have to be wins. Stories of **partial success** or **failure** are valid and often more credible, provided you show what you did with the outcome. \"The prototype was rejected by users; I interviewed five of them, found the navigation confused them, and rebuilt it in a week\" is a legitimate result.\n\nThen comes **reflection**, usually one or two sentences. Good reflection is specific and behavioural: what you would do again, what you would do differently, and what you now do routinely as a consequence. \"I now confirm priorities in writing at the start of a project\" is behaviour change. \"I learnt a lot about teamwork\" says nothing. Avoid two extremes: the **humble-brag** (\"my only mistake was caring too much\") and **self-flagellation**, which makes the listener doubt your judgement. Aim for a calm statement of the cause and the correction.\n\nTrade-offs: an honest modest result with strong reflection beats an inflated one that collapses when the interviewer asks \"how did you measure that?\" Employers often value candidates who can look at their own work critically.\n\n**Comparable evidence matters.** If you compare two periods, keep the definition and counting unit fixed. Report who or what was counted, the period, and any missing records. A change after your action does not prove that your action caused it. Use “after” for the sequence and name an important alternative explanation when you know one.",
    "exercise": {
      "prompt": "Take three of your story cards and rewrite the result and learning lines. For each, state which kind of evidence you have (measurement, observation, feedback or plain statement) and where it comes from. Add one sentence of learning that describes a behaviour you now follow. For at least one story, choose an experience with a partial or negative result.\n\nOptional evidence check: use the fictional room-booking record in the worked example. Write a two-sentence answer using its 16:00 cutoff. Then answer: “Did you personally confirm the rooms, and can you prove the checklist caused the change?”",
      "guidance": "If you cannot say how you know an outcome, soften it or drop it. Test your learning sentence by asking: could someone watch me and see this change? If not, make it more concrete.\n\nFor the room-booking record, count request rows, not email messages or unique students. Keep all rows; a late confirmation is not an on-time confirmation.",
      "selfCheck": "Each result names its evidence type and source, no figure is unverifiable, one story has an honest partial or negative outcome, and each learning line describes an observable change in how you work.\n\nFor the optional check, award one point each for (1) both numerator/denominator pairs with the correct cutoff, (2) separating the checklist and reminder from staff confirmations, (3) declining to infer causation and naming the smaller second batch, and (4) naming the specific next measurement. Aim for 4/4 before using this pattern in an interview; this is not a graded checkpoint."
    },
    "workedExample": {
      "title": "Check an interview claim against a booking log",
      "steps": [
        "Fictional inputs: a campus volunteer named Ayo logged room requests for two one-week batches. The cutoff was 16:00 on Friday in both weeks. Outcomes: Week 1 requests A1–A6 confirmed by cutoff, A7 confirmed Saturday, A8 still pending. Week 2 requests B1–B5 confirmed by cutoff, B6 still pending.",
        "Count room requests, not people, messages or eventual confirmations. Week 1: 6 of 8 confirmed on time (75%). Week 2: 5 of 6 (about 83%). There were fewer total requests and fewer on-time confirmations in absolute numbers in Week 2. Saturday is late, not a success under this cutoff.",
        "Separate ownership from the team result. The volunteer made a missing-details checklist and sent one Thursday reminder; room-office staff made the confirmations. The two groups were small and had different request volumes. No hours saved, impact on event attendance, or causal improvement was measured.",
        "Model interview answer: “I made a missing-details checklist and reminded organisers on Thursday; room staff made the confirmations. By Friday at 16:00, their log showed 6 of 8 on time in the first week and 5 of 6 in the next.”",
        "Model follow-up: “I did not confirm rooms myself, and two differently sized batches cannot isolate the checklist’s effect. Next time I would log application completeness and time to confirmation across several weeks using the same cutoff.”"
      ]
    }
  },
  "negotiation": {
    "version": "1.0.0",
    "id": "concessions-and-packages",
    "exercise": {
      "prompt": "A fictional captioning studio quotes the same set of transcripts in every package. Standard delivery costs ₦80,000. Next-day delivery adds ₦12,000; an optional style walkthrough adds ₦6,000. Require ₦40,000 contribution. Write three offers: standard only, next-day without walkthrough, and standard with walkthrough. The client picks next-day and requests a 5% discount on it. Calculate the discounted fee and contribution, and write one truthful conditional counter plus one question.",
      "guidance": "Add the actual delivery costs first, then add the required contribution to solve for each fee. Apply the 5% to the offered next-day fee, not its contribution. A faster option is not worth less to deliver just because the client wants a lower price.",
      "selfCheck": "One point each: (1) standard ₦120,000, next-day ₦132,000, and walkthrough ₦126,000; (2) each contributes ₦40,000 before discount; (3) discounted next-day fee ₦125,400, less ₦92,000 cost = ₦33,400, below the floor; (4) a conditional trade and a neutral question. Example: If standard delivery meets your needs, then I can offer ₦120,000 without a walkthrough; next-day stays ₦132,000. What needs to happen before the standard delivery date? Aim for 4/4 before using the pattern; this is optional practice, not a graded checkpoint."
    },
    "workedExample": {
      "title": "Build three offers with the same contribution",
      "steps": [
        "Use a fictional freelance studio's internal ledger for one fixed scope: standard delivery costs ₦180,000; a rush slot adds ₦20,000; a handover call adds ₦10,000. Contribution means fee minus delivery cost, not revenue or net company profit. The studio requires at least ₦100,000 contribution on this job.",
        "Offer A, Budget: ₦280,000, standard delivery, no call. Contribution is ₦280,000 − ₦180,000 = ₦100,000. Offer B, Deadline: ₦300,000, rush delivery, no call. Contribution is ₦300,000 − ₦200,000 = ₦100,000. Offer C, Handover: ₦290,000, standard delivery, call included. Contribution is ₦290,000 − ₦190,000 = ₦100,000. Keep the underlying deliverable identical.",
        "Show all three together and ask which best fits the client's constraint. If they pick B and ask for ₦270,000, rush contribution would be ₦70,000, below the floor. Their choice suggests speed matters but does not prove why. Ask which dependency needs the earlier date.",
        "Make the exchange explicit: If standard delivery works, then I can offer ₦280,000 for the same deliverable without the call; if rush is essential, the price remains ₦300,000. Record the chosen price and delivery date before doing extra work. Do not share your private floor or invent a deadline."
      ]
    }
  },
  "scholarship-application-mastery": {
    "version": "1.0.0",
    "id": "final-audit-and-submission",
    "exercise": {
      "prompt": "Take a complete (real or synthetic) application package and run the three-pass audit plus the file check. Write a one-page audit log listing each fault found, how you fixed it, and the contingency plan you would follow if the portal failed at the internal deadline.\n\nOptional fictional replay: the new statement export is 2,000,001 bytes, the referee receives the link at 15:05 WAT on 11 February, and the applicant sees Draft saved at 21:55 WAT. Write a three-row audit log. For each row give the evidence, status and immediate safe action. Do not contact any real provider for this exercise.",
      "guidance": "Use the script from this lesson or perform the same checks manually. Include at least one consistency check across two documents. If you find no faults, repeat the reader pass on a different day and record what you changed.",
      "selfCheck": "The log lists faults by pass. File limits are those of the call. The contingency plan names a second browser or device, evidence to capture and a contact address from the official page.\n\nOptional answer key: (1) the file is one byte over the exact cap; re-export under or at 2,000,000 bytes and visually check it again; (2) the link arrived five minutes after the referee cutoff, with no proof of receipt; mark the referee requirement unresolved and check only the official late-reference policy rather than assuming a waiver; (3) a draft is not a submission, even with 20 minutes left before the applicant cutoff; attempt the permitted submission only after the portal confirms the required prerequisites, and record any error without sending documents by email. The three rows are ungraded and do not change course progress."
    },
    "workedExample": {
      "title": "Running the audit on submission eve, with a fictional midnight crossover",
      "steps": [
        "Print or open the call sheet and tick every required item against the files in the FINAL folder, noting any missing or extra file.",
        "Compare every repeated fact (names, dates, institutions, numbers, grades) across all documents and fix each mismatch at its source.",
        "Run the file-check script with the call's real limits, then correct every reported problem and run it again until it prints nothing.",
        "Open every file in a normal viewer and confirm page count, orientation, legibility and signatures.",
        "Read the written answers aloud after a break, and ask a trusted reader what the application says about you.",
        "Write the contingency steps (alternate browser, screenshots, provider contact address) on the tracker row before you begin uploading.",
        "Worked case (invented): the Harbour Steps Study Award closes to applicants on 12 February 2027 at 00:15 EAT (UTC+03:00). Its referee upload closes separately on 11 February at 17:00 EAT. The applicant is in Lagos (WAT, UTC+01:00). The notice requires one statement PDF at most 2,000,000 bytes and a referee upload marked Received. It does not accept applications by email.",
        "Translate both deadlines before opening the portal. The applicant cutoff is 11 February at 22:15 WAT (21:15 UTC); the referee cutoff is 11 February at 15:00 WAT (14:00 UTC). An internal finish at 19:00 WAT on 11 February gives the applicant 3 hours 15 minutes of margin, but it is already 4 hours after the referee cutoff. Set an earlier separate referee check, such as 12:00 WAT that day.",
        "Audit the statement and portal independently. The first export is 2,050,000 bytes: it is 50,000 over the stated decimal cap, even though it is below 2 MiB. Replace it with a 1,950,000-byte export, then reopen every page to confirm it is complete and legible. The applicant dashboard says Draft saved and the reference says Link sent; neither confirms receipt. Check each required status, and save separate receipts when the portal confirms each step. If the final portal fails, record the time and error and use the official support channel without attaching application documents."
      ]
    }
  }
};

export function lessonEditorialView(slug: string, version: string, lesson: LessonPresentation & { id: string }): LessonPresentation {
  const entry = Object.hasOwn(corrections, slug) ? corrections[slug] : undefined;
  const correction = entry?.version === version && entry.id === lesson.id ? entry : undefined;
  const exercise = correction?.exercise ?? lesson.exercise;
  const worked = correction?.workedExample ?? lesson.workedExample;
  return {
    explanation: correction?.explanation ?? lesson.explanation,
    exercise: { prompt: exercise.prompt, guidance: exercise.guidance, selfCheck: exercise.selfCheck },
    ...(worked ? { workedExample: { title: worked.title, steps: [...worked.steps] } } : {}),
  };
}
