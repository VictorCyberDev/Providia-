import type { Opportunity } from "../../src/data/types";
import type { EvidenceAuthority, EvidenceKind, EvidenceRecord } from "../../src/domain/career/types";
import { emptyFacts, emptyPrefs, toCareerOpportunity, type CareerOpportunity, type CareerProfile } from "../../src/domain/launch";
import type { IntelProfile } from "../../src/lib/intel/profile";

export const TODAY = "2026-10-25";

const fresh = (source = "https://example.org/official") => ({ status: "confirmed" as const, checkedAt: TODAY, source, method: "editorial" as const, evidence: "Recorded from the official page" });

/** A complete, verified internship record (test data only, never shipped). Override any field. */
export function opp(over: Partial<Opportunity> & { id: string }): Opportunity {
  const { id, ...rest } = over;
  return {
    id,
    slug: id,
    title: `Test ${id}`,
    shortTitle: `Test ${id}`,
    summary: "Fixture opportunity used by unit tests.",
    provider: "Fixture Provider",
    trust: "verified",
    country: "NG",
    continent: "africa",
    levels: ["undergraduate", "postgraduate"],
    fields: ["any"],
    funding: "stipend",
    amountText: "",
    deadline: "2026-12-20",
    badges: [],
    eligibility: { countries: "any" },
    requirements: [
      { doc: "cv", label: "CV", status: "confirmed" },
      { doc: "statement", label: "Motivation statement", status: "confirmed" },
    ],
    officialUrl: "https://example.org/official",
    lastVerified: TODAY,
    type: "internship",
    verification: {
      officialSource: fresh(),
      applicationPortal: { status: "unchecked" },
      deadline: fresh(),
      funding: fresh(),
      eligibility: fresh(),
      provider: fresh(),
    },
    scamSignals: [],
    sources: ["https://example.org/official", "https://example.org/other"],
    ...rest,
  };
}

export function career(over: Partial<Opportunity> & { id: string }): CareerOpportunity {
  const c = toCareerOpportunity(opp(over));
  if (!c) throw new Error("fixture is not a career kind");
  return c;
}

export const intel = (over: Partial<IntelProfile> = {}): IntelProfile => ({ country: "NG", level: "undergraduate", fields: [], course: "", cgpa: null, goals: [], constraints: {}, ...over });

let n = 0;
export const ev = (skill: string, kind: EvidenceKind, authority: EvidenceAuthority): EvidenceRecord => ({ id: `e${++n}`, skill, kind, authority, at: `${TODAY}T00:00:00Z` });
export const levelEv = {
  exposed: (s: string) => ev(s, "self_declared", "learner"),
  learning: (s: string) => ev(s, "lesson_completed", "system"),
  practised: (s: string) => ev(s, "exercise_completed", "system"),
  assessed: (s: string) => ev(s, "assessment_passed", "system"),
  demonstrated: (s: string) => ev(s, "project_accepted", "rubric"),
};

export const profile = (over: Partial<CareerProfile> = {}): CareerProfile => ({ intel: intel(), facts: emptyFacts(), prefs: emptyPrefs(), evidence: [], ...over });

export const known = <T>(value: T) => ({ state: "known" as const, value });
