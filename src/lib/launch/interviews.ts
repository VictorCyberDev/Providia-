import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FRAMEWORKS } from "@/domain/career/registry";
import { toPublic, validateInterviewSet, type InterviewQuestion, type InterviewSet, type PublicQuestion } from "@/domain/launch/interview";

/**
 * Loads the authored interview sets (content/interviews/<set>.json). Server only (reads the file system).
 * A set that fails validation is NOT served: it is reported in `errors` and a test fails, so a malformed set can never reach a learner.
 * The deployed bundle must include content/interviews/** (see docs/integration/launch.md).
 */
export interface LoadedInterviews {
  sets: InterviewSet[];
  errors: string[];
}

const dir = () => join(process.cwd(), "content", "interviews");
let cache: LoadedInterviews | null = null;

export function loadInterviews(opts: { fresh?: boolean; dir?: string } = {}): LoadedInterviews {
  if (cache && !opts.fresh && !opts.dir) return cache;
  const base = opts.dir ?? dir();
  const sets: InterviewSet[] = [];
  const errors: string[] = [];
  if (!existsSync(base)) return { sets, errors: [`${base} does not exist`] };
  for (const f of readdirSync(base).filter((x) => x.endsWith(".json")).sort()) {
    try {
      const set = JSON.parse(readFileSync(join(base, f), "utf8")) as InterviewSet;
      const problems = validateInterviewSet(set, FRAMEWORKS);
      if (set.id !== f.replace(/\.json$/, "")) problems.push(`${f}: set id must match the file name`);
      if (problems.length) errors.push(...problems);
      else sets.push(set);
    } catch (e) {
      errors.push(`${f}: ${e instanceof Error ? e.message : "unreadable"}`);
    }
  }
  const out = { sets, errors };
  if (!opts.dir) cache = out;
  return out;
}

export const getSet = (id: string): InterviewSet | undefined => loadInterviews().sets.find((s) => s.id === id);

export function findQuestion(setId: string, questionId: string): { set: InterviewSet; question: InterviewQuestion } | null {
  const set = getSet(setId);
  const question = set?.questions.find((q) => q.id === questionId);
  return set && question ? { set, question } : null;
}

const labelsFor = (set: InterviewSet): Map<string, string> => {
  if (set.kind !== "role") return new Map((set.competencies ?? []).map((c) => [c.id, c.name]));
  const fw = FRAMEWORKS.find((f) => f.roles.some((r) => r.id === set.roleId));
  return new Map((fw?.competencies ?? []).map((c) => [c.id, c.name]));
};

export const competencyLabel = (set: InterviewSet, id: string): string => labelsFor(set).get(id) ?? id;

export function publicQuestion(set: InterviewSet, q: InterviewQuestion): PublicQuestion {
  return toPublic(q, set, competencyLabel(set, q.competency));
}

/** Total authored questions across served sets. */
export const questionCount = (sets: InterviewSet[]): number => sets.reduce((n, s) => n + s.questions.length, 0);
