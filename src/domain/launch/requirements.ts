import { LEVELS } from "../career/types";
import { emptyRequirements, LANGUAGE_LEVELS, UNKNOWN, known, type CareerRequirements, type Known, type RequiredLevel, type SkillRequirement } from "./types";

/**
 * Parses the raw `career` block of an opportunity record (content/opportunities/*.json or a collected record).
 * Strict by design: a field that is malformed becomes UNKNOWN and is reported, it is never repaired or guessed, and a
 * whole block that is not an object is treated as absent. The result therefore never states more than the record did.
 *
 * Raw shape of a Known field: { "state": "known", "value": ... } or { "state": "unknown" } (or the field omitted).
 */
export interface ParsedCareerBlock {
  value: CareerRequirements;
  errors: string[];
  /** True when the record carried a career block at all. */
  present: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const ISO2 = /^[A-Z]{2}$/;
const SKILL_ID = /^[a-z]+\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ROLE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STUDY = ["secondary", "undergraduate", "postgraduate"];
const MODES = ["on_site", "hybrid", "remote", "in_person"];
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

class Bad extends Error {}
const bad = (m: string): never => {
  throw new Bad(m);
};

/** Reads one Known field. `read` returns the typed value or calls bad(). A malformed field becomes unknown and is reported. */
function field<T>(raw: Record<string, unknown>, key: string, read: (v: unknown) => T, errors: string[]): Known<T> {
  const f = raw[key];
  if (f === undefined) return UNKNOWN;
  if (!isObj(f) || (f.state !== "known" && f.state !== "unknown")) {
    errors.push(`${key}: must be {state:"known",value} or {state:"unknown"}`);
    return UNKNOWN;
  }
  if (f.state === "unknown") return UNKNOWN;
  try {
    return known(read(f.value));
  } catch (e) {
    if (e instanceof Bad) {
      errors.push(`${key}: ${e.message}`);
      return UNKNOWN;
    }
    throw e;
  }
}

function countries(v: unknown): string[] {
  if (!Array.isArray(v)) return bad("countries must be an array of ISO alpha-2 codes");
  if (!v.every((c) => typeof c === "string" && ISO2.test(c))) return bad("countries must be upper-case ISO alpha-2 codes");
  return [...new Set(v as string[])];
}

export function parseCareerBlock(input: unknown, opts: { knownSkills?: ReadonlySet<string> } = {}): ParsedCareerBlock {
  if (!isObj(input)) return { value: emptyRequirements(), errors: input === undefined || input === null ? [] : ["career block is not an object"], present: false };
  const errors: string[] = [];
  const out = emptyRequirements();

  if (input.roleIds !== undefined) {
    if (Array.isArray(input.roleIds) && input.roleIds.every((r) => typeof r === "string" && ROLE_ID.test(r))) out.roleIds = [...new Set(input.roleIds as string[])];
    else errors.push("roleIds: must be an array of role ids");
  }

  out.skills = field<SkillRequirement[]>(input, "skills", (v) => {
    if (!Array.isArray(v)) return bad("skills must be an array");
    const seen = new Set<string>();
    const list: SkillRequirement[] = [];
    for (const s of v) {
      if (!isObj(s)) return bad("each skill must be an object");
      const skill = s.skill;
      const level = s.level;
      const strength = s.strength;
      if (typeof skill !== "string" || !SKILL_ID.test(skill)) return bad(`bad skill id ${String(skill)}`);
      if (opts.knownSkills && !opts.knownSkills.has(skill)) return bad(`skill ${skill} is not in the career registry`);
      if (typeof level !== "string" || level === "unknown" || !(LEVELS as readonly string[]).includes(level)) return bad(`skill ${skill}: bad level`);
      if (strength !== "hard" && strength !== "preferred") return bad(`skill ${skill}: strength must be hard or preferred`);
      if (seen.has(skill)) return bad(`skill ${skill} listed twice`);
      seen.add(skill);
      list.push({ skill, level: level as RequiredLevel, strength });
    }
    return list;
  }, errors);

  out.workAuthorization = field(input, "workAuthorization", (v) => {
    if (!isObj(v)) return bad("must be an object");
    if (v.mode !== "unrestricted" && v.mode !== "restricted" && v.mode !== "sponsorship_offered") return bad("mode must be unrestricted, restricted or sponsorship_offered");
    const c = v.countries === undefined ? [] : countries(v.countries);
    if (v.mode === "restricted" && !c.length) return bad("restricted needs the countries the right to work must be held in");
    return { mode: v.mode, countries: c };
  }, errors);

  out.location = field(input, "location", (v) => {
    if (!isObj(v)) return bad("must be an object");
    if (typeof v.mode !== "string" || !MODES.includes(v.mode)) return bad("mode must be on_site, hybrid, remote or in_person");
    const c = v.countries === undefined ? [] : countries(v.countries);
    if (v.mode !== "remote" && !c.length) return bad("on_site, hybrid and in_person need the country the work is done in");
    const place = text(v.place, 120);
    return { mode: v.mode as "on_site" | "hybrid" | "remote" | "in_person", countries: c, ...(place ? { place } : {}) };
  }, errors);

  out.languages = field(input, "languages", (v) => {
    if (!Array.isArray(v)) return bad("must be an array");
    const list = [];
    for (const l of v) {
      if (!isObj(l) || typeof l.language !== "string" || !/^[a-z]{2,3}$/.test(l.language)) return bad("language must be an ISO 639 code such as en");
      if (l.level !== undefined && !(LANGUAGE_LEVELS as readonly string[]).includes(l.level as string)) return bad(`language ${l.language}: bad level`);
      list.push({ language: l.language, ...(l.level ? { level: l.level as (typeof LANGUAGE_LEVELS)[number] } : {}) });
    }
    return list;
  }, errors);

  out.degree = field(input, "degree", (v) => {
    if (!isObj(v)) return bad("must be an object");
    if (v.minLevel !== "none" && !STUDY.includes(v.minLevel as string)) return bad("minLevel must be none, secondary, undergraduate or postgraduate");
    if (v.status !== "completed" && v.status !== "enrolled_or_completed") return bad("status must be completed or enrolled_or_completed");
    return { minLevel: v.minLevel as "none" | "secondary" | "undergraduate" | "postgraduate", status: v.status };
  }, errors);

  out.experience = field(input, "experience", (v) => {
    if (!isObj(v) || typeof v.minMonths !== "number" || !Number.isInteger(v.minMonths) || v.minMonths < 0 || v.minMonths > 600) return bad("minMonths must be a whole number of months, 0 to 600");
    return { minMonths: v.minMonths };
  }, errors);

  out.compensation = field(input, "compensation", (v) => {
    if (!isObj(v) || typeof v.paid !== "boolean") return bad("paid must be true or false");
    const t = text(v.text, 200);
    return { paid: v.paid, ...(t ? { text: t } : {}) };
  }, errors);

  const stated = text(input.statedSkillsText, 1000);
  if (stated) out.statedSkillsText = stated;
  return { value: out, errors, present: true };
}

/** Hard skills, preferred skills, and whether the source stated any skills at all. */
export function skillsOf(r: CareerRequirements): { stated: boolean; hard: SkillRequirement[]; preferred: SkillRequirement[] } {
  if (r.skills.state !== "known") return { stated: false, hard: [], preferred: [] };
  return { stated: true, hard: r.skills.value.filter((s) => s.strength === "hard"), preferred: r.skills.value.filter((s) => s.strength === "preferred") };
}
