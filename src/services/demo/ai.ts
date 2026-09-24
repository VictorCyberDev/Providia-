import type { AiService, InterviewQuestion, LetterContext, StatementContext, StatementRefine } from "../types";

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
  async draft(kind, input, opts) {
    await new Promise((r) => setTimeout(r, 350));
    await stream(fillBrackets(CANNED[kind] ?? CANNED.improve!, input), opts);
  },
  async ask(question, _ctx, opts) {
    await new Promise((r) => setTimeout(r, 400));
    const hit = ASK.find((a) => a.match.test(question));
    await stream(hit ? hit.answer : DEFAULT_ASK, opts);
  },
  interview(ctx) {
    return interviewFor(ctx);
  },
  async statement(ctx, opts) {
    await new Promise((r) => setTimeout(r, 500));
    await stream(buildStatement(ctx, 0), opts);
  },
  async refine(mode, ctx, opts) {
    await new Promise((r) => setTimeout(r, 400));
    await stream(refineStatement(mode, ctx), opts);
  },
  async letter(ctx, opts) {
    await new Promise((r) => setTimeout(r, 500));
    await stream(buildLetter(ctx), opts);
  },
};

/* ---------- Workspace: statement interview, draft, refine; letters (all canned, sample) ---------- */

/** Replace known [Placeholders] with values the user already gave. Unknown ones stay for the user to fill. */
function fillBrackets(text: string, input: Record<string, string>): string {
  const map: Record<string, string | undefined> = {
    "[Referee name]": input.referee,
    "[programme]": input.programme,
    "[date]": input.deadline,
    "[Your name]": input.name,
    "[context]": input.context,
  };
  let out = text;
  for (const [k, v] of Object.entries(map)) if (v) out = out.split(k).join(v);
  return out;
}

const clean = (s: string) => s.trim().replace(/\s+/g, " ");
const endStop = (s: string) => (!s ? s : /[.!?…”"]$/.test(s) ? s : `${s}.`);
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);
const sentences = (p: string) => p.match(/[^.!?…]+[.!?…]+["”]?|[^.!?…]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [p];

function interviewFor(ctx: Omit<StatementContext, "answers">): InterviewQuestion[] {
  const eng = /engineer/i.test(ctx.course) || /engineer/i.test(ctx.programme);
  return [
    {
      question: `Let’s start with you. In a sentence or two: what are you studying, and what do you want to do with it?`,
      chips: ["My course and level", "The problem I care about", "Where I’ll be in 5 years"],
    },
    {
      question: `Great. Now tell me about a problem you solved${eng ? " with engineering" : ""}, even a small one. What happened, and what did you do?`,
      chips: ["A class project", "Something at home", "A club or competition"],
    },
    {
      question: `Last one. What would the ${ctx.programme || "scholarship"} change for you, and what will you do next?`,
      chips: ["Fees, so I can focus", "The placement or mentorship", "A project I want to build"],
    },
  ];
}

/**
 * Builds a draft that QUOTES the user's own answers (n22) and only adds short
 * connecting lines. Anything in [brackets] is for the user to write.
 */
export function buildStatement(ctx: StatementContext, variant: 0 | 1): string {
  const [a0 = "", a1 = "", a2 = ""] = ctx.answers.map((a) => endStop(clean(a)));
  const course = ctx.course || "my course";
  const programme = ctx.programme || "this scholarship";
  if (variant === 1) {
    return [
      `I learn best by fixing problems that affect the people around me. ${a1}`,
      `${a0} Studying ${course} gives me the tools; that experience gave me the reason.`,
      `With support from the ${programme}, I will keep building practical solutions where they are needed most. What would help most: ${lowerFirst(a2)} [Name one specific next step in your own words.]`,
    ].join("\n\n");
  }
  return [
    a1,
    `That is why I study ${course}. ${a0}`,
    `Here is what the ${programme} would change for me: ${lowerFirst(a2)} [Add one sentence on what you will build next, and who it helps.]`,
  ].join("\n\n");
}

const FORMAL: Array<[RegExp, string]> = [
  [/\bI'm\b|\bI’m\b/g, "I am"],
  [/\bI've\b|\bI’ve\b/g, "I have"],
  [/\bI'll\b|\bI’ll\b/g, "I will"],
  [/\bdon't\b|\bdon’t\b/g, "do not"],
  [/\bcan't\b|\bcan’t\b/g, "cannot"],
  [/\bwon't\b|\bwon’t\b/g, "will not"],
  [/\bit's\b|\bit’s\b/g, "it is"],
  [/\bIt's\b|\bIt’s\b/g, "It is"],
  [/\bthat's\b|\bthat’s\b/g, "that is"],
  [/\ba lot of\b/g, "many"],
  [/\bgot\b/g, "received"],
  [/\bkids\b/g, "children"],
];

export function refineStatement(mode: StatementRefine, ctx: StatementContext & { text: string }): string {
  const text = ctx.text.trim();
  const paras = text.split(/\n{2,}/);
  switch (mode) {
    case "shorter":
      return paras
        .map((p) => sentences(p.replace(/\s*\[[^\]]*\]/g, "")).slice(0, 2).join(" "))
        .filter(Boolean)
        .join("\n\n");
    case "warmer": {
      const out = [...paras];
      out[0] = `${out[0]} I still remember how it felt when it finally worked.`;
      out[out.length - 1] = `${out[out.length - 1]!.replace(/would change for me:/, "would mean to me, and to the people I build for:")} Thank you for reading my story.`;
      return out.join("\n\n");
    }
    case "formal": {
      let out = text;
      for (const [re, rep] of FORMAL) out = out.replace(re, rep);
      if (out === text) out = `I am writing to apply for the ${ctx.programme || "scholarship"}.\n\n${out}`;
      return out;
    }
    case "opening": {
      const first = sentences(paras[0] ?? "")[0] ?? "";
      const rest = (paras[0] ?? "").slice(first.length).trim();
      const opening = `It started with one problem: ${lowerFirst(first)}`;
      return [[opening, rest].filter(Boolean).join(" "), ...paras.slice(1)].join("\n\n");
    }
    case "regenerate":
      return buildStatement(ctx, text.startsWith("I learn best") ? 0 : 1);
  }
}

/** Turns the student's notes into the referee's voice (first person → name). Referee edits everything. */
function toRefereeVoice(s: string, first: string, referee: string): string {
  const refShort = referee.replace(/\s*\(sample\)\s*/i, "").trim();
  let out = endStop(clean(s))
    .replace(/\bI am\b|\bI’m\b|\bI'm\b/g, `${first} is`)
    .replace(/\bI have\b|\bI’ve\b|\bI've\b/g, `${first} has`)
    .replace(/(^|[^A-Za-z])I (?=[a-z])/g, (_m, p: string) => `${p}${first} `)
    .replace(/\bme\b/g, first)
    .replace(/\bmy\b/g, "their")
    .replace(/\bMy\b/g, `${first}’s`)
    .replace(/\bour\b/g, "their")
    .replace(/\bOur\b/g, "Their");
  // The referee is the writer: "Dr. Okeke taught Chidera…" → "I taught Chidera…"
  if (refShort) out = out.split(refShort).join("I");
  return out;
}

export function buildLetter(ctx: LetterContext): string {
  const first = ctx.studentName.split(" ")[0] || "the candidate";
  const [, , knows = "", achievements = "", leadership = "", story = ""] = ctx.answers;
  const v = (s: string) => toRefereeVoice(s, first, ctx.refereeName);
  const role = ctx.template === "employer" ? "supervised" : ctx.template === "leadership" ? "worked alongside" : "taught";
  const parts = [
    ctx.recipient ? `Dear Members of the ${ctx.recipient.replace(/^the\s+/i, "")} Selection Committee,` : "To the Selection Committee,",
    `I am pleased to recommend ${ctx.studentName} for the ${ctx.programme || "[programme]"}. ${knows ? v(knows) : `I ${role} ${first} [when and in what context].`}`,
  ];
  if (achievements) parts.push(`Among ${first}’s achievements, I would highlight this: ${v(achievements)}`);
  if (leadership) parts.push(`${first} also takes responsibility beyond what is required. ${v(leadership)}`);
  if (story) parts.push(`One moment stays with me. ${v(story)}`);
  parts.push("[Referee adds their own observations here]");
  parts.push(`I recommend ${first} without reservation.`);
  parts.push("[Referee’s name, title and signature — added by the referee]");
  return parts.join("\n\n");
}
