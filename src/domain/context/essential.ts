import type { ProvidiaUserContext } from "./types";

/**
 * Two kinds of personalisation, deliberately separate:
 *
 *  ESSENTIAL (the service the person asked for): the education profile they typed in is ALWAYS used to find and
 *  rank opportunities: country, level, course/field, academic result, stated goals and destination preferences.
 *  Turning off the optional switch must never cripple matching.
 *
 *  OPTIONAL (consent-gated): behavioural recommendation learning, marketing personalisation, product-improvement
 *  analytics, non-essential experiments, optional AI document processing. These need their own switch.
 */
export interface OptionalPersonalisation {
  behaviouralLearning: boolean;
  marketing: boolean;
  anonymousImprovement: boolean;
  experiments: boolean;
  aiDocumentProcessing: boolean;
}

export const NO_OPTIONAL: OptionalPersonalisation = { behaviouralLearning: false, marketing: false, anonymousImprovement: false, experiments: false, aiDocumentProcessing: false };

/** Legacy consent keys -> the explicit optional capabilities they used to blanket-cover. */
export function optionalFromLegacyConsents(c: { personalise?: { on: boolean }; aiProfile?: { on: boolean }; anonImprove?: { on: boolean } } | undefined): OptionalPersonalisation {
  return {
    // The legacy "personalise" switch gated matching itself. It now gates ONLY behavioural learning.
    behaviouralLearning: Boolean(c?.personalise?.on),
    marketing: false,
    anonymousImprovement: Boolean(c?.anonImprove?.on),
    experiments: false,
    aiDocumentProcessing: Boolean(c?.aiProfile?.on),
  };
}

/** The fields matching may read. Independent of any optional switch. */
export function essentialMatchingInputs(ctx: ProvidiaUserContext) {
  return {
    country: ctx.education.educationCountry?.value ?? "",
    level: ctx.education.level ?? "",
    field: ctx.education.field ?? "",
    course: ctx.education.course ?? "",
    result: ctx.education.academicResult ?? null,
    goals: ctx.destinations.opportunityTypes,
    destinations: ctx.destinations.preferredCountries,
  };
}

export const ESSENTIAL_COPY = "Providia uses your education profile to find and rank opportunities that fit you.";
