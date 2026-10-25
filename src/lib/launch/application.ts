import type { Opportunity } from "@/data/types";
import { DOC_TYPES } from "@/data/doc-types";
import { daysUntil } from "@/lib/format";
import { buildApplicationOsPlan, type ApplicationOsPlan, type ApplicationOsRequirement } from "@/lib/intel/application-os";
import { mentionsInterview } from "@/lib/intel/next-action";
import { assessReadiness } from "@/lib/intel/readiness";
import type { ReadinessResult } from "@/lib/intel/types";
import type { Application, CvDoc, LetterDraft, VaultDoc } from "@/lib/store";
import { careerLifecycle, hasDeadline, type CareerOpportunity } from "@/domain/launch/opportunity";
import type { NbaApplication } from "@/domain/launch/nba";

/**
 * Career opportunities use the SAME Application, readiness and Application OS machinery as every other opportunity (M9, M10).
 * This file only adapts them; nothing here is a second application model, and nothing here submits anything: submission
 * stays on the provider's own portal.
 *
 * Gates (same as the Application OS page): requirements -> portal review -> final review -> submit on the official portal.
 */
export const PORTAL_REVIEW = "m9:portal-reviewed";
export const FINAL_REVIEW = "m9:final-reviewed";

export interface ApplicationContext {
  vault: VaultDoc[];
  letters: LetterDraft[];
  cv?: CvDoc;
  today: string;
}

export function daysLeftOf(o: Pick<Opportunity, "deadline">, today: string): number | null {
  return hasDeadline(o) ? daysUntil(o.deadline, new Date(`${today}T00:00:00Z`)) : null;
}

/** M7 readiness for a career opportunity, before or during an application. */
export function readinessFor(o: Opportunity, app: Application | null, ctx: ApplicationContext): ReadinessResult {
  return assessReadiness({ requirements: o.requirements, app, vault: ctx.vault, letters: ctx.letters, cv: ctx.cv });
}

/** The Application OS plan (Discover, Decide, Prepare, Review, Submit, Confirm) for an application on a career opportunity. */
export function osPlanFor(o: Opportunity, app: Application, ctx: ApplicationContext): ApplicationOsPlan {
  const readiness = readinessFor(o, app, ctx);
  const requirements: ApplicationOsRequirement[] = o.requirements.map((req, i) => ({
    key: req.doc,
    label: readiness.items[i]?.label ?? req.label,
    done: readiness.items[i]?.status === "covered",
    kind: req.doc === "statement" ? "statement" : req.doc === "recommendation" ? "letter" : DOC_TYPES[req.doc]?.vault ? "vault" : "other",
    verify: req.status === "verify",
    verified: Boolean(app.checklist[`verify:${req.doc}`]),
  }));
  return buildApplicationOsPlan({
    status: app.status,
    daysLeft: daysLeftOf(o, ctx.today),
    // An empty requirement list means Providia could not record one from the official page: unknown, not complete.
    requirementsKnown: o.requirements.length > 0,
    portalReviewed: Boolean(app.checklist[PORTAL_REVIEW]),
    finalReviewed: Boolean(app.checklist[FINAL_REVIEW]),
    requirements,
  });
}

/** What the launch NBA needs to know about one application on a career opportunity. */
export function nbaApplication(c: CareerOpportunity, app: Application, ctx: ApplicationContext, interviewInProcess?: boolean): NbaApplication {
  let interview = interviewInProcess ?? false;
  if (interviewInProcess === undefined) {
    try {
      interview = mentionsInterview(c.o);
    } catch {
      interview = false;
    }
  }
  return {
    appId: app.id,
    oppId: app.oppId,
    status: app.status,
    plan: osPlanFor(c.o, app, ctx),
    daysLeft: daysLeftOf(c.o, ctx.today),
    lifecycle: careerLifecycle(c.o, ctx.today),
    interviewInProcess: interview,
    href: `/app/applications/${app.id}`,
  };
}
