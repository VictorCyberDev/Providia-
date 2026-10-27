import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FRAMEWORKS } from "@/domain/career/registry";
import { toPublic, validateInterviewSet, type InterviewQuestion, type InterviewSet, type PublicQuestion } from "@/domain/launch/interview";

/**
 * Loads the authored interview sets (content/interviews/<set>.json). Server only.
 * Production reads are statically scoped to content/interviews so the deployment tracer includes
 * only the authored interview assets, not the whole repository. `opts.dir` is a test-only escape
 * hatch and is explicitly excluded from Turbopack tracing.
 */
export interface LoadedInterviews {
  sets: InterviewSet[];
  errors: string[];
}

const productionDir = () => join(process.cwd(), "content", "interviews");
let cache: LoadedInterviews | null = null;

function parseSet(file: string, filename: string): { set?: InterviewSet; errors: string[] } {
  try {
    const set = JSON.parse(readFileSync(file, "utf8")) as InterviewSet;
    const problems = validateInterviewSet(set, FRAMEWORKS);
    if (set.id !== filename.replace(/\.json$/, "")) problems.push(`${filename}: set id must match the file name`);
    return problems.length ? { errors: problems } : { set, errors: [] };
  } catch (error) {
    return { errors: [`${filename}: ${error instanceof Error ? error.message : "unreadable"}`] };
  }
}

function loadProductionInterviews(): LoadedInterviews {
  const base = productionDir();
  const sets: InterviewSet[] = [];
  const errors: string[] = [];
  if (!existsSync(base)) return { sets, errors: [`${base} does not exist`] };
  for (const filename of readdirSync(base).filter((name) => name.endsWith(".json")).sort()) {
    // Static root + dynamic filename keeps tracing bounded to content/interviews.
    const parsed = parseSet(join(process.cwd(), "content", "interviews", filename), filename);
    if (parsed.set) sets.push(parsed.set);
    errors.push(...parsed.errors);
  }
  return { sets, errors };
}

function loadFixtureInterviews(base: string): LoadedInterviews {
  const sets: InterviewSet[] = [];
  const errors: string[] = [];
  if (!existsSync(/* turbopackIgnore: true */ base)) return { sets, errors: [`${base} does not exist`] };
  for (const filename of readdirSync(/* turbopackIgnore: true */ base).filter((name) => name.endsWith(".json")).sort()) {
    try {
      const file = join(/* turbopackIgnore: true */ base, filename);
      const set = JSON.parse(readFileSync(/* turbopackIgnore: true */ file, "utf8")) as InterviewSet;
      const problems = validateInterviewSet(set, FRAMEWORKS);
      if (set.id !== filename.replace(/\.json$/, "")) problems.push(`${filename}: set id must match the file name`);
      if (problems.length) errors.push(...problems);
      else sets.push(set);
    } catch (error) {
      errors.push(`${filename}: ${error instanceof Error ? error.message : "unreadable"}`);
    }
  }
  return { sets, errors };
}

export function loadInterviews(opts: { fresh?: boolean; dir?: string } = {}): LoadedInterviews {
  if (opts.dir) return loadFixtureInterviews(opts.dir);
  if (cache && !opts.fresh) return cache;
  const out = loadProductionInterviews();
  cache = out;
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
