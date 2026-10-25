import { LANGUAGE_LEVELS, emptyFacts, emptyPrefs, type LanguageLevel, type LaunchFacts, type LaunchPrefs, type StudyLevel, type WorkMode } from "@/domain/launch/types";
import type { LaunchProfileRow } from "./store";

/**
 * Validation of the facts and preferences a learner states for career matching. Strict and explicit about "not said" (null, the field
 * omitted or null in the body) versus "said none" (an empty list): the matching code treats them differently and so does this.
 * Nothing here is skill evidence.
 */
export type ProfileResult = { ok: true; value: LaunchProfileRow } | { ok: false; error: string };

const ISO2 = /^[A-Z]{2}$/;
const LANG = /^[a-z]{2,3}$/;
const DEGREES = ["none", "secondary", "undergraduate", "postgraduate"];
const MODES = ["on_site", "hybrid", "remote"];
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function parseLaunchProfile(input: unknown): ProfileResult {
  if (!isObj(input)) return { ok: false, error: "expected an object" };
  const facts: LaunchFacts = emptyFacts();
  const prefs: LaunchPrefs = emptyPrefs();

  if (input.rightToWork !== undefined && input.rightToWork !== null) {
    if (!Array.isArray(input.rightToWork) || input.rightToWork.length > 30 || !input.rightToWork.every((c) => typeof c === "string" && ISO2.test(c))) return { ok: false, error: "rightToWork must be a list of upper-case country codes" };
    facts.rightToWork = [...new Set(input.rightToWork as string[])];
  }
  if (input.languages !== undefined && input.languages !== null) {
    if (!Array.isArray(input.languages) || input.languages.length > 20) return { ok: false, error: "languages must be a short list" };
    const seen = new Set<string>();
    const out: NonNullable<LaunchFacts["languages"]> = [];
    for (const l of input.languages) {
      if (!isObj(l) || typeof l.language !== "string" || !LANG.test(l.language) || seen.has(l.language)) return { ok: false, error: "each language needs a unique ISO 639 code such as en" };
      if (l.level !== undefined && l.level !== null && !(LANGUAGE_LEVELS as readonly string[]).includes(l.level as string)) return { ok: false, error: `language ${l.language}: bad level` };
      seen.add(l.language);
      out.push({ language: l.language, ...(l.level ? { level: l.level as LanguageLevel } : {}) });
    }
    facts.languages = out;
  }
  if (input.experienceMonths !== undefined && input.experienceMonths !== null) {
    if (typeof input.experienceMonths !== "number" || !Number.isInteger(input.experienceMonths) || input.experienceMonths < 0 || input.experienceMonths > 600) return { ok: false, error: "experienceMonths must be a whole number of months, 0 to 600" };
    facts.experienceMonths = input.experienceMonths;
  }
  if (input.completedDegree !== undefined && input.completedDegree !== null) {
    if (typeof input.completedDegree !== "string" || !DEGREES.includes(input.completedDegree)) return { ok: false, error: "completedDegree must be none, secondary, undergraduate or postgraduate" };
    facts.completedDegree = input.completedDegree as "none" | StudyLevel;
  }
  if (input.willingToRelocate !== undefined && input.willingToRelocate !== null) {
    if (typeof input.willingToRelocate !== "boolean") return { ok: false, error: "willingToRelocate must be true or false" };
    facts.willingToRelocate = input.willingToRelocate;
  }
  if (input.workModes !== undefined && input.workModes !== null) {
    if (!Array.isArray(input.workModes) || input.workModes.length > 3 || !input.workModes.every((m) => typeof m === "string" && MODES.includes(m))) return { ok: false, error: "workModes must be on_site, hybrid and/or remote" };
    prefs.workModes = [...new Set(input.workModes as WorkMode[])];
  }
  if (input.paidOnly !== undefined && input.paidOnly !== null) {
    if (typeof input.paidOnly !== "boolean") return { ok: false, error: "paidOnly must be true or false" };
    prefs.paidOnly = input.paidOnly;
  }
  return { ok: true, value: { facts, prefs } };
}
