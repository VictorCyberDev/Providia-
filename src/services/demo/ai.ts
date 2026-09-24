import type { AiService } from "../types";

/**
 * Demo AI: canned sample responses streamed word-by-word. No model is called.
 * Every surface that shows this output labels it "AI suggestion — sample".
 */

const CANNED: Record<string, string> = {
  outline: `Here is a structure you could adapt — replace every bracket with your own experience:

1. Opening moment (2–3 sentences): a specific scene where you first noticed [the problem you care about].
2. What you did about it: one concrete action, what it took, and what changed. Include a number if you have one.
3. What you learned: a skill or belief that shifted, in your own words.
4. Why this programme: connect two specific features of the programme to your next step.
5. Close: where this leaves you and who benefits.

Tip: reviewers remember one vivid detail more than a list of achievements.`,
  opening: `[Sample opening — rewrite in your voice] The generator coughed twice and the classroom went dark, so we finished the chemistry practical by the light of eleven phones. That evening I started keeping a notebook of every experiment our school could not run.`,
  improve: `Suggestions (not applied automatically):
• Your second paragraph lists four activities; pick the one where you changed something and give it three sentences.
• "I am passionate about" appears twice — show the passion through an action instead.
• The final sentence restates the prompt. End on what you will do next.`,
  shorten: `To cut ~15%: merge your first two sentences, remove the list of clubs in paragraph three, and replace "in order to" with "to" (appears 3 times).`,
  "brag-sheet": `Brag sheet for your referee (edit before sending):
• Course or context: [module / role] with [referee], [term & year]
• Two moments they saw first-hand: [e.g. led the lab re-design], [e.g. tutored classmates weekly]
• Skills you hope they can speak to: [independent research], [leadership under pressure]
• What the programme values (from the listing): [criteria]
• Deadline and how to submit: [date], [portal/email from the official listing]`,
  "request-email": `Subject: Would you be willing to write a recommendation?

Dear [Referee name],

I am applying for [programme], which closes on [date]. You taught me in [context], and I would be grateful if you felt able to write a letter about [specific strengths].

I have attached a one-page summary of what we worked on together and the programme's criteria. If the timing does not work, I completely understand.

Thank you for considering it,
[Your name]`,
};

const ASK: Array<{ match: RegExp; answer: string }> = [
  {
    match: /fee|pay|cost|charge/i,
    answer:
      "Legitimate scholarships almost never charge an application or 'processing' fee. If a listing asks you to pay to apply or to 'release' an award, treat it as a scam signal and check it with Scam Shield. (Sample answer — demo build.)",
  },
  {
    match: /gpa|grade|cgpa/i,
    answer:
      "Minimum grades in this sample listing are marked 'verify with provider' because conversions between scales vary. Use the CGPA calculator for an estimate, then confirm the official requirement on the provider's site. (Sample answer — demo build.)",
  },
  {
    match: /deadline|when|date/i,
    answer:
      "The deadline shown is from the sample listing. Always confirm the time zone on the official page and aim to submit at least 48 hours early. (Sample answer — demo build.)",
  },
];

const DEFAULT_ASK =
  "In the full product I would answer using only the listing and your saved profile, and cite where each fact comes from. In this demo build, answers are canned samples — try asking about fees, grades or deadlines.";

async function stream(text: string, opts: { signal?: AbortSignal; onToken: (c: string) => void }) {
  const parts = text.split(/(\s+)/);
  for (const p of parts) {
    if (opts.signal?.aborted) return;
    opts.onToken(p);
    await new Promise((r) => setTimeout(r, p.trim() ? 18 + Math.random() * 30 : 0));
  }
}

export const demoAi: AiService = {
  async draft(kind, _input, opts) {
    await new Promise((r) => setTimeout(r, 350));
    await stream(CANNED[kind] ?? CANNED.improve!, opts);
  },
  async ask(question, _ctx, opts) {
    await new Promise((r) => setTimeout(r, 400));
    const hit = ASK.find((a) => a.match.test(question));
    await stream(hit ? hit.answer : DEFAULT_ASK, opts);
  },
};
