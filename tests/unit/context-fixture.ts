import { defaultProfile, type Profile } from "../../src/lib/store";
import { buildUserContext } from "../../src/domain/context/build";
import type { ApplicationLike, OpportunityLike } from "../../src/domain/requirements/types";

export const profileOf = (p: Partial<Profile>): Profile => ({ ...defaultProfile, ...p });
export const ctxOf = (p: Partial<Profile>, extra: Partial<Parameters<typeof buildUserContext>[0]> = {}) => buildUserContext({ profile: profileOf(p), ...extra });

/** The five acceptance-scenario students (spec part 81). */
export const STUDENTS = {
  nigerianUg: { country: "NG", countrySource: "manual", level: "undergraduate", course: "Biotechnology", fields: ["science"], cgpa: { value: 4.2, scale: 5 } },
  usUg: { country: "US", countrySource: "manual", level: "undergraduate", course: "Biology", fields: ["science"], cgpa: { value: 3.4, scale: 4 } },
  indianSecondary: { country: "IN", countrySource: "manual", level: "secondary", course: "", fields: ["science"], cgpa: null },
  ukGraduate: { country: "GB", countrySource: "manual", level: "postgraduate", course: "Chemistry", fields: ["science"], cgpa: null },
  germanGraduate: { country: "DE", countrySource: "manual", level: "postgraduate", course: "Mechanical engineering", fields: ["engineering"], cgpa: null },
} satisfies Record<string, Partial<Profile>>;

export const opp = (o: Partial<OpportunityLike> = {}): OpportunityLike => ({
  id: "commonwealth-2026", title: "Commonwealth Scholarship", country: "GB", deadline: "2026-12-01", officialUrl: "https://example.org/apply", lastVerified: "2026-10-01",
  requirements: [
    { doc: "transcript", label: "Academic transcript", status: "confirmed" },
    { doc: "cv", label: "CV", status: "confirmed" },
    { doc: "recommendation", label: "Two recommendation letters", status: "confirmed" },
  ],
  statementPrompt: { prompt: "Why you?", words: 500 },
  ...o,
});

export const app = (a: Partial<ApplicationLike> = {}): ApplicationLike => ({ id: "app1", oppId: "commonwealth-2026", status: "in-progress", checklist: {}, statement: null, letterIds: [], ...a });
