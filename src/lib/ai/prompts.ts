import { describeAskContext, sanitizeAskContext } from "@/domain/ask/context";
import { getOpportunity } from "@/data";
import type { LetterContext, StatementContext, StatementRefine } from "@/services/types";

/** What the browser may ask the server to write. Everything is plain text in, plain text out. */
export type AiTask =
  | { task: "draft"; kind: DraftKind; input: Record<string, string> }
  | { task: "ask"; question: string; opportunityId?: string; context?: unknown }
  | { task: "statement"; ctx: StatementContext }
  | { task: "refine"; mode: StatementRefine; ctx: StatementContext & { text: string } }
  | { task: "letter"; ctx: LetterContext };
export type DraftKind = "outline" | "opening" | "improve" | "shorten" | "brag-sheet" | "request-email";

type Msg = { role: "system" | "user"; content: string };

const HOUSE = [
  "You are Providia's writing helper for students applying for scholarships, many of them in Nigeria and elsewhere in Africa. Some are under 18.",
  "Write in plain British English that a student would be comfortable signing. No jargon, no clichés such as 'passionate' or 'ever since I was young'.",
  "Never invent facts about the student or referee: no achievements, experiences, feelings, backstory, grades, numbers, names, dates or places they did not give you. Every factual sentence must come from what they wrote. Where a detail would help but isn't given, write a short placeholder in [square brackets] for them to fill instead of making it up.",
  "Check before you finish: remove or bracket any claim you can't point to in the details given. Plain facts written well beat impressive claims that aren't true; a reader may rely on this.",
  "Output only the text itself: no preamble such as 'Here is', no markdown headings, no bold, no notes about being an AI.",
].join("\n");

const cut = (s: unknown, n = 2000) => String(s ?? "").slice(0, n).trim();
const list = (xs: unknown[], n = 1500) => xs.map((x, i) => `${i + 1}. ${cut(x, n) || "[no answer]"}`).join("\n");

function listingFacts(id?: string): string {
  const o = id ? getOpportunity(id) : undefined;
  if (!o) return "";
  const reqs = o.requirements.map((r) => `- ${r.label}${r.status === "verify" ? " (not confirmed; check the official page)" : ""}`).join("\n");
  return [
    `Listing: ${o.title} (run by ${o.provider})`,
    `Summary: ${o.summary}`,
    `Funding: ${o.amountText}`,
    `Levels: ${o.levels.join(", ")}`,
    `Deadline: ${o.deadline || "rolling"}${o.deadlineNote ? ` (${o.deadlineNote})` : ""}`,
    `Who can apply: ${o.eligibility.countries === "any" ? "any country" : o.eligibility.countries.join(", ")}${o.eligibility.note ? `. ${o.eligibility.note}` : ""}`,
    o.minCgpa ? `Minimum grade: ${o.minCgpa.value} on a ${o.minCgpa.scale}-point scale` : "",
    reqs ? `Requirements:\n${reqs}` : "",
    o.statementPrompt ? `Essay prompt: ${o.statementPrompt.prompt}` : "",
    `Official page: ${o.officialUrl} (last checked ${o.lastVerified})`,
  ]
    .filter(Boolean)
    .join("\n");
}

function statementBrief(ctx: StatementContext) {
  return [
    `Student's first name: ${cut(ctx.firstName, 80) || "[name]"}`,
    `Course: ${cut(ctx.course, 200) || "[course]"}`,
    ctx.level ? `Level: ${cut(ctx.level, 80)}` : "",
    `Scholarship: ${cut(ctx.programme, 200) || "[scholarship]"}`,
    ctx.prompt ? `Essay prompt: ${cut(ctx.prompt, 1000)}` : "",
    `Target length: about ${Math.min(Math.max(ctx.words || 400, 150), 1000)} words`,
    `The student's own answers:\n${list(ctx.answers)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

const REFINE: Record<StatementRefine, string> = {
  shorter: "Make it about 30% shorter. Keep the student's strongest specific details and their voice.",
  warmer: "Make it warmer and more personal without adding any new facts.",
  formal: "Make it more formal: no contractions or slang, same content.",
  opening: "Rewrite only the opening so it starts with a specific moment from the student's answers. Keep the rest as it is.",
  regenerate: "Write a fresh draft from the student's answers with a different structure from the current one.",
};

const DRAFT: Record<DraftKind, string> = {
  outline: "Suggest a five-part outline for this personal statement, one line per part, based on the details given.",
  opening: "Suggest two alternative opening sentences for this personal statement, based only on the details given.",
  improve: "Give three short, specific suggestions to improve this text. Do not rewrite it.",
  shorten: "Suggest where to cut about 15% from this text, as a short list.",
  "brag-sheet": "Write a one-page brag sheet the student can send their referee: context of how they know each other, two moments the referee saw first-hand, skills to speak to, what the scholarship values, deadline and how to submit. Use [brackets] for anything not given.",
  "request-email": "Write a short, polite email from the student asking the referee to write a recommendation. Include a subject line first, mention the deadline, and make it easy to say no.",
};

export function buildMessages(t: AiTask): { messages: Msg[]; maxTokens: number } {
  switch (t.task) {
    case "ask": {
      const facts = listingFacts(t.opportunityId);
      const ctx = describeAskContext(sanitizeAskContext(t.context));
      return {
        maxTokens: 400,
        messages: [
          {
            role: "system",
            content: `${HOUSE}\nAnswer questions about scholarships and applying for them in under 120 words. ${facts ? "Use only the listing facts below for anything about this listing; if the answer isn't there, say so and point to the official page." : "If a question needs facts about a specific scholarship, say to check its official page."} Never promise that someone is eligible or will win. Genuine scholarships don't charge application or 'release' fees: say so whenever money comes up. Never ask for passwords, codes, bank or card details.${ctx ? `\n\nWhat Providia already shows this student (use it to answer; do not invent beyond it):\n${ctx}` : ""}${facts ? `\n\n${facts}` : ""}`,
          },
          { role: "user", content: cut(t.question, 1000) },
        ],
      };
    }
    case "statement":
      return {
        maxTokens: 1600,
        messages: [
          { role: "system", content: `${HOUSE}\nDraft a scholarship personal statement in the student's first person, built from their own answers. Reuse their words and specifics closely; add only short connecting sentences and [bracketed] prompts for anything worth adding that they didn't say. 3 to 5 paragraphs separated by blank lines. It is fine for the draft to be shorter than the target if the answers are short.` },
          { role: "user", content: statementBrief(t.ctx) },
        ],
      };
    case "refine":
      return {
        maxTokens: 1600,
        messages: [
          { role: "system", content: `${HOUSE}\nYou are revising a scholarship personal statement. ${REFINE[t.mode]} Return the full revised statement, paragraphs separated by blank lines.` },
          { role: "user", content: `${statementBrief(t.ctx)}\n\nCurrent draft:\n${cut(t.ctx.text, 8000)}` },
        ],
      };
    case "letter": {
      const c = t.ctx;
      const kind = { academic: "an academic reference from a lecturer or teacher", leadership: "a character and leadership reference", employer: "a reference from an employer or supervisor" }[c.template];
      return {
        maxTokens: 1400,
        messages: [
          {
            role: "system",
            content: `${HOUSE}\nDraft ${kind}, written in the first person BY THE REFEREE about the student, for the referee to edit and sign. Structure: salutation; one sentence on how they know the student; then two or three flowing paragraphs that weave the answers together in natural, warm prose, adding at most one sentence per fact on the quality it shows (for example rigour or leadership), never new events, methods or results; for each empty answer, a one-line [bracketed prompt] such as [Add an example of her teamwork]; a warm, clear recommendation; sign-off with the referee's name and [title, institution, contact]. Short and true is better than long.`,
          },
          {
            role: "user",
            content: [
              `Student: ${cut(c.studentName, 120) || "[student name]"}`,
              `Referee: ${cut(c.refereeName, 120) || "[referee name]"}`,
              `Scholarship or programme: ${cut(c.programme, 200) || "[programme]"}`,
              c.recipient ? `Addressed to: ${cut(c.recipient, 200)}` : "",
              `Answers:\n${list(c.answers)}`,
            ]
              .filter(Boolean)
              .join("\n"),
          },
        ],
      };
    }
    case "draft": {
      const input = Object.entries(t.input ?? {})
        .slice(0, 12)
        .map(([k, v]) => `${cut(k, 40)}: ${cut(v, 3000)}`)
        .join("\n");
      return {
        maxTokens: 900,
        messages: [
          { role: "system", content: `${HOUSE}\n${DRAFT[t.kind] ?? DRAFT.improve}` },
          { role: "user", content: input || "[no details given]" },
        ],
      };
    }
  }
}

export function isAiTask(x: unknown): x is AiTask {
  if (!x || typeof x !== "object") return false;
  const t = (x as { task?: unknown }).task;
  const o = x as Record<string, unknown>;
  if (t === "ask") return typeof o.question === "string";
  if (t === "draft") return typeof o.kind === "string" && o.kind in DRAFT;
  if (t === "statement" || t === "letter") return !!o.ctx && typeof o.ctx === "object" && Array.isArray((o.ctx as { answers?: unknown }).answers);
  if (t === "refine") return typeof o.mode === "string" && o.mode in REFINE && !!o.ctx && typeof (o.ctx as { text?: unknown }).text === "string";
  return false;
}
