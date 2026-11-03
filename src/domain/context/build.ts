import { resultFromLegacyCgpa } from "../academic/result";
import type { AcademicResult, Confidence, EducationLevel, Located, LocationSource, ProfileReadiness, ProvidiaUserContext } from "./types";
import { isIso2, locatedFromLegacy, located } from "./location";

/** Structural slice of the store. Keeps the domain free of React/store imports. */
export interface LegacyContextInput {
  profile: {
    country?: string;
    countrySource?: "ip" | "manual";
    level?: EducationLevel | "";
    course?: string;
    fields?: string[];
    institution?: string;
    cgpa?: { value: number; scale: number } | null;
    result?: AcademicResult;
    goals?: string[];
    constraints?: { destinations?: string[] };
    /** Additive fields (migration 0138). Absent for accounts that predate it. */
    citizenshipCountries?: string[];
    residenceCountry?: string;
    destinationCountries?: string[];
    locationFacts?: Partial<Record<"educationCountry" | "residenceCountry" | "citizenshipCountries", { source: LocationSource; confidence: Confidence; at?: string }>>;
  };
  saved?: Array<string | { oppId?: string; id?: string }>;
  applications?: Array<{ id: string; oppId: string; status: string }>;
  vault?: Array<{ type: string }>;
  environment?: { detectedCountry?: string | null; timezone?: string; locale?: string; currency?: string };
  current?: { opportunityId?: string; applicationId?: string; requirementId?: string };
}

const ACTIVE = new Set(["in-progress", "saved"]);

export function profileReadiness(c: Pick<ProvidiaUserContext, "education">): ProfileReadiness {
  const missing: ProfileReadiness["missingForMatching"] = [];
  if (!c.education.educationCountry) missing.push("educationCountry");
  if (!c.education.level) missing.push("level");
  if (!c.education.course && !c.education.field) missing.push("field");
  const canMatch = missing.length === 0;
  const canCheckAcademicEligibility = Boolean(c.education.academicResult);
  return {
    canMatch,
    canCheckAcademicEligibility,
    missingForMatching: missing,
    summary: !canMatch
      ? "Add your country, level and course so Providia can match opportunities."
      : canCheckAcademicEligibility
        ? "Enough to match and check grades. Add documents when you are ready to apply."
        : "Enough to match opportunities. Add your result to check academic eligibility.",
  };
}

/**
 * Legacy store -> canonical context. Explicit new fields win over the legacy `profile.country`,
 * which is only a migration candidate (so it is never reported as "confirmed" unless the signup said so).
 */
export function buildUserContext(input: LegacyContextInput): ProvidiaUserContext {
  const p = input.profile;
  const f = p.locationFacts ?? {};
  const fact = (v: string | undefined, k: "educationCountry" | "residenceCountry") => (v && isIso2(v) && f[k] ? located(v, f[k]!.source, f[k]!.confidence, f[k]!.at) : null);
  // Explicit provenance wins; otherwise the legacy single `country` is only a migration candidate.
  const education = fact(p.country, "educationCountry") ?? locatedFromLegacy(p.country, p.countrySource);
  const citizenship: Located<string[]> | null = p.citizenshipCountries?.length && f.citizenshipCountries ? { value: p.citizenshipCountries.filter(isIso2), source: f.citizenshipCountries.source, confidence: f.citizenshipCountries.confidence } : null;
  const level = p.level || undefined;
  const detected = input.environment?.detectedCountry;
  const savedIds = (input.saved ?? []).map((s) => (typeof s === "string" ? s : (s.oppId ?? s.id ?? ""))).filter(Boolean);
  const destinations = [...new Set([...(p.destinationCountries ?? []), ...(p.constraints?.destinations ?? [])].filter(isIso2))];
  const result = p.result ?? resultFromLegacyCgpa(p.cgpa, education?.value, level);

  const ctx: ProvidiaUserContext = {
    identity: { citizenshipCountries: citizenship },
    education: {
      educationCountry: education,
      ...(p.institution ? { currentInstitution: { name: p.institution, ...(education ? { country: education.value } : {}) } } : {}),
      history: [],
      ...(level ? { level } : {}),
      ...(p.fields?.[0] ? { field: p.fields[0] } : {}),
      ...(p.course ? { course: p.course } : {}),
      ...(result ? { academicResult: result } : {}),
    },
    destinations: { preferredCountries: destinations, opportunityTypes: p.goals ?? [] },
    environment: {
      // IP is only ever a hint here; it is never promoted into education/citizenship.
      ...(detected && isIso2(detected) ? { detectedCountry: detected } : {}),
      residenceCountry: fact(p.residenceCountry, "residenceCountry") ?? (detected && isIso2(detected) ? located(detected, "ip", "inferred") : null),
      ...(input.environment?.timezone ? { timezone: input.environment.timezone } : {}),
      ...(input.environment?.locale ? { locale: input.environment.locale } : {}),
      ...(input.environment?.currency ? { currency: input.environment.currency } : {}),
    },
    progress: {
      documentsAvailable: [...new Set((input.vault ?? []).map((d) => d.type))],
      savedOpportunityIds: savedIds,
      activeApplicationIds: (input.applications ?? []).filter((a) => ACTIVE.has(a.status)).map((a) => a.id),
      readiness: { canMatch: false, canCheckAcademicEligibility: false, missingForMatching: [], summary: "" },
    },
    ...(input.current ? { currentContext: input.current } : {}),
  };
  ctx.progress.readiness = profileReadiness(ctx);
  return ctx;
}
