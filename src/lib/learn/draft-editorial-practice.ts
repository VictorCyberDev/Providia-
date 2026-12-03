type PreviewContext = {
  demo: boolean;
  explicitlyEnabled: boolean;
};

type EditorialPractice = Readonly<{
  title: string;
  prompt: string;
  guidance: string;
  selfCheck: string;
}>;

// Deliberately no Course types or mutation here. Keep draft practice outside the
// registered version hash and all assessment, progress and certificate inputs.
const CLAIM_AUDIT: EditorialPractice = Object.freeze({
  "title": "Optional practice: audit one scholarship claim",
  "prompt": "**35-minute practice · fictional campus repair clinic.** Write a private claim audit and a four-sentence response of no more than 110 words. The funder’s fictional question asks what you contributed, what result you can defend, and what you would measure next.\n\nAudit this opening: “I ran a campus repair programme that helped 30 students, doubled successful repairs from 33% to 75% and cut waste.”\n\n**A. First clinic:** Six devices R01–R06 attempted. R01 and R02 powered on at checkout.\n\n**B. Second clinic:** Eight devices S01–S08 attempted. S01 through S06 powered on at checkout. S03 appears twice in the raw passing events because it was retested. IDs are devices, not people. There is no later functionality check.\n\n**C. Sign-in:** 30 rows across the two clinics; 18 distinct person codes, including observers. There is no link between a code and a device.\n\n**D. Minutes:** You proposed a symptom-label card after the first clinic and tested it with the coordinator at the second. The coordinator ran both clinics; two technicians repaired devices. Donated spare parts arrived before the second clinic. Device conditions were not matched across clinics. No disposal or waste was measured.",
  "guidance": "Use one line per claim: claim; unit and window; packet letter; keep, narrow or remove; revision. Calculate checkout results from unique passing devices divided by unique devices attempted. Name one other plausible explanation. Draft four sentences: your action, the team’s role, the observed result and one next measurement. Use no more than 110 words. Stop before reading the self-check. Never reuse these fictional data in an actual application.",
  "selfCheck": "Compare your draft after you finish. The logs support 2/6 and 6/8 distinct attempted devices powering on at checkout (about 33.3% and 75%); the repeat must not make it 7/8. Sign-in supports 18 distinct codes, not 30 people helped. The card did not establish the cause, and no waste was measured. A passing draft credits the coordinator and technicians, names a confounder and proposes a measurement addressing a limitation. Count four sentences; ≤110 words.\n\n**Worked response (fictional):** After observing the first clinic, I proposed a symptom-label card and tested it with the clinic coordinator. The coordinator ran both clinics and two technicians did the repairs. Two of six attempted devices powered on at the first checkout and six of eight at the second, but new spare parts also arrived, so I cannot isolate the card’s effect. Next time I would record device condition and available parts at intake and check, with permission, which devices still work after 30 days."
});

export function getDraftEditorialPractice(
  courseSlug: string, version: string, lessonId: string, context: PreviewContext,
): EditorialPractice | null {
  if (!context.demo || !context.explicitlyEnabled) return null;
  return courseSlug === "personal-statements" && version === "1.0.0" && lessonId === "specific-claims"
    ? CLAIM_AUDIT : null;
}
