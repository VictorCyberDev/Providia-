"use client";
import { getState, setState, uid, type LetterDetails, type LetterDraft } from "@/lib/store";

export type Template = LetterDraft["template"];

export const TEMPLATES: Array<{ id: Template; title: string; sub: string }> = [
  { id: "academic", title: "Academic", sub: "From a lecturer or HOD" },
  { id: "leadership", title: "Leadership", sub: "From a club, SUG or volunteer lead" },
  { id: "employer", title: "Employer / internship", sub: "From a supervisor" },
];

const NOUN: Record<Template, string> = { academic: "lecturer", leadership: "club lead", employer: "supervisor" };

export interface LetterQuestion {
  q: string;
  helper: string;
  chips: string[];
  short: string; // used in "Next: …" hints
}

export function letterQuestions(t: Template, programme?: string): LetterQuestion[] {
  const noun = NOUN[t];
  return [
    { q: "Who is your referee?", helper: "Their name and title, as they’d sign it.", chips: ["Dr.", "Prof.", "Mrs.", "Mr."], short: "your referee" },
    {
      q: "What are you applying for?",
      helper: "We’ll name it in the letter.",
      chips: [programme, "A scholarship", "A master’s programme"].filter(Boolean) as string[],
      short: "what it’s for",
    },
    {
      q: `How does your ${noun} know you?`,
      helper: "One or two sentences is plenty.",
      chips:
        t === "academic"
          ? ["Taught my course", "Project supervisor", "Level adviser"]
          : t === "leadership"
            ? ["Club or society", "Student union", "Volunteer project"]
            : ["Internship", "Part-time job", "Industrial placement"],
      short: "how they know you",
    },
    { q: "What achievements could they mention?", helper: "Things they saw or can check. Numbers help.", chips: ["A grade or ranking", "A project result", "An award or prize"], short: "achievements" },
    { q: "Any leadership roles?", helper: "Optional. Skip it if none come to mind.", chips: ["Class rep", "Club or society lead", "Volunteer work"], short: "leadership roles" },
    { q: "A short story they witnessed?", helper: "One moment that shows who you are.", chips: ["Helped others", "Solved a hard problem", "Came back from a setback"], short: "a personal story" },
  ];
}

/** Older letters stored only the "how they know you" answer. Normalise to the 6-slot order. */
export function normalizeAnswers(l: LetterDraft): string[] {
  const a = l.answers.length === 1 ? [l.refereeName.replace(/\s*\(sample\)/i, ""), "", l.answers[0] ?? ""] : [...l.answers];
  while (a.length < 6) a.push("");
  if (!a[0] && l.refereeName) a[0] = l.refereeName.replace(/\s*\(sample\)/i, "");
  return a.slice(0, 6);
}

export const refereeShort = (l: LetterDraft) => (l.refereeName || "your referee").replace(/\s*\(sample\)/i, "");

export function updateLetter(id: string, patch: (l: LetterDraft) => LetterDraft) {
  setState((s) => ({ ...s, letters: s.letters.map((l) => (l.id === id ? { ...patch(l), updatedAt: Date.now() } : l)) }));
}

/** Creates a letter; answers about you are reused from your last letter (n23). */
/** Free plan: this many new letters each calendar month (Plus: no monthly limit, plus official letterheads). */
export const FREE_LETTERS_PER_MONTH = 5;

/** Letters started this calendar month (counts toward the Free allowance). */
export function lettersThisMonth(letters: LetterDraft[], now = new Date()): number {
  const m = now.getMonth();
  const y = now.getFullYear();
  return letters.filter((l) => {
    const at = new Date(l.createdAt ?? l.updatedAt ?? 0);
    return at.getMonth() === m && at.getFullYear() === y;
  }).length;
}

export function createLetter(appId: string | null): string {
  const s = getState();
  const last = s.letters[0];
  const reuse = last ? normalizeAnswers(last) : [];
  const answers = ["", "", reuse[2] ?? "", reuse[3] ?? "", reuse[4] ?? "", reuse[5] ?? ""];
  const id = uid("let");
  const now = Date.now();
  const letter: LetterDraft = {
    id,
    template: "academic",
    refereeName: "",
    refereeEmail: "",
    answers,
    text: "",
    versions: [],
    share: null,
    appId: appId ?? undefined,
    createdAt: now,
    updatedAt: now,
    stage: "template",
    step: 0,
  };
  setState((st) => ({
    ...st,
    letters: [letter, ...st.letters],
    applications: appId ? st.applications.map((a) => (a.id === appId && !a.letterIds.includes(id) ? { ...a, letterIds: [...a.letterIds, id] } : a)) : st.applications,
  }));
  return id;
}

export function newShareToken(): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return Array.from({ length: 12 }, () => abc[Math.floor(Math.random() * abc.length)]).join("");
}
export const shortLink = (link: string) => {
  const tok = link.split("/r/")[1] ?? link;
  return `providia.app/r/${tok.slice(0, 4)}…${tok.slice(-2)}`;
};

/** Starting values for the letter details: the student's university from their profile, the recipient from the linked application. */
export function defaultDetails(l: LetterDraft, opp?: { provider: string; title: string } | null): LetterDetails {
  if (l.details) return l.details;
  const s = getState();
  const last = s.letters.find((x) => x.id !== l.id && x.details)?.details;
  const institution = /^\[.*\]$/.test(s.profile.institution.trim()) ? "" : s.profile.institution.trim();
  return {
    inUniversity: last?.inUniversity ?? true,
    university: last?.university ?? institution,
    department: last?.department ?? (s.profile.course ? `Department of ${s.profile.course}` : ""),
    universityAddress: last?.universityAddress ?? "",
    recipient: opp ? `${opp.title}` : "",
    recipientAddress: "",
    blankLetterhead: last?.blankLetterhead ?? false,
  };
}

export const splitLines = (s: string) => s.split(/\n|,\s*(?=\S)/).map((x) => x.trim()).filter(Boolean);
