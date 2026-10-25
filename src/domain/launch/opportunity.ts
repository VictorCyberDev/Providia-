import type { Opportunity } from "@/data/types";
import { opportunityDomainKind } from "@/lib/opportunity-domain.mjs";
import { FRESH_DAYS } from "@/lib/intel/config";
import { lifecycle } from "@/lib/intel/verification";
import { parseCareerBlock } from "./requirements";
import { isLaunchKind, KIND_LABEL, type CareerRequirements, type LaunchKind } from "./types";

/**
 * A career-linked opportunity is an ordinary Opportunity (Provider -> Programme -> Cycle, evidence, verification, Application
 * OS) plus an optional `career` block. Nothing here is a second opportunity model: this file only reads what is already there.
 */
export interface CareerOpportunity {
  /** The ordinary opportunity record; Application OS, readiness and M7 work on it unchanged. */
  o: Opportunity;
  kind: LaunchKind;
  kindLabel: string;
  requirements: CareerRequirements;
  /** Whether the record carried a valid career block. Without one every career fact is unknown. */
  hasCareerBlock: boolean;
  /** Problems found in the career block (the affected fields are unknown). */
  blockErrors: string[];
}

export const kindOf = (o: Pick<Opportunity, "domain" | "type" | "title" | "shortTitle">): string => o.domain?.kind ?? opportunityDomainKind(o as never);

/** Null when the opportunity is not a career-launch kind. */
export function toCareerOpportunity(o: Opportunity, opts: { knownSkills?: ReadonlySet<string> } = {}): CareerOpportunity | null {
  const kind = kindOf(o);
  if (!isLaunchKind(kind)) return null;
  const parsed = parseCareerBlock(o.career, opts);
  return { o, kind, kindLabel: KIND_LABEL[kind], requirements: parsed.value, hasCareerBlock: parsed.present, blockErrors: parsed.errors };
}

/**
 * Where an opportunity stands in time. Expired means closed: it is never shown as open.
 *   closed           the stated closing date has passed
 *   upcoming         it has not opened yet
 *   open / closing-soon   a stated closing date has not passed
 *   open-unconfirmed no closing date is stated, and the listing was verified within FRESH_DAYS
 *   unverified       no closing date is stated and the last check is older than FRESH_DAYS (or missing): not shown as open
 *   withdrawn        flagged as a warning listing
 */
export type CareerLifecycle = "closed" | "upcoming" | "open" | "closing-soon" | "open-unconfirmed" | "unverified" | "withdrawn";

const day = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);

export const hasDeadline = (o: Pick<Opportunity, "deadline">): boolean => /^\d{4}-\d{2}-\d{2}/.test(o.deadline ?? "");

export function careerLifecycle(o: Pick<Opportunity, "opens" | "deadline" | "lastVerified" | "trust">, today: string): CareerLifecycle {
  if (o.trust === "warning") return "withdrawn";
  if (hasDeadline(o)) return lifecycle(o, today);
  // No stated closing date: openness has to be earned by a recent check, otherwise it is treated as unverified.
  if (o.opens && day(o.opens) > day(today)) return "upcoming";
  const age = o.lastVerified ? day(today) - day(o.lastVerified) : Infinity;
  return age >= 0 && age <= FRESH_DAYS ? "open-unconfirmed" : "unverified";
}

/** The only states in which Providia may describe an opportunity as open for applications. */
export const isOpenState = (s: CareerLifecycle): boolean => s === "open" || s === "closing-soon" || s === "open-unconfirmed";

export const lifecycleLabel = (s: CareerLifecycle): string => {
  switch (s) {
    case "open":
      return "Open";
    case "closing-soon":
      return "Closing soon";
    case "open-unconfirmed":
      return "Open (no closing date stated)";
    case "upcoming":
      return "Not open yet";
    case "closed":
      return "Closed";
    case "unverified":
      return "Not recently verified, check the official page";
    case "withdrawn":
      return "Flagged by Providia, not recommended";
  }
};
