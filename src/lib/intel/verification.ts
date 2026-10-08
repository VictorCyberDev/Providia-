import type { FieldCheck, Opportunity, Verification, VerifiedField } from "@/data/types";
import { FRESH_DAYS } from "./config";
import type { Lifecycle } from "./types";

/**
 * Verification and lifecycle state of an opportunity, from its per-field evidence. A field only shows as
 * verified when there is a recorded check; stale or changed checks are shown as such, never hidden.
 */
export const FIELD_LABEL: Record<VerifiedField, string> = {
  officialSource: "Official source",
  applicationPortal: "Application portal",
  deadline: "Deadline",
  funding: "Funding",
  eligibility: "Eligibility",
  provider: "Provider",
};

const DAY = 86_400_000;
const dayNo = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);

export type FieldState = "verified" | "stale" | "changed" | "unconfirmed" | "unchecked";

export interface FieldSummary {
  field: VerifiedField;
  label: string;
  state: FieldState;
  ageDays: number | null;
  check: FieldCheck;
}

export function fieldState(c: FieldCheck | undefined, today: string): { state: FieldState; ageDays: number | null } {
  if (!c || c.status === "unchecked") return { state: "unchecked", ageDays: null };
  const age = c.checkedAt ? dayNo(today) - dayNo(c.checkedAt) : null;
  if (c.status === "changed") return { state: "changed", ageDays: age };
  if (c.status === "unconfirmed") return { state: "unconfirmed", ageDays: age };
  if (age === null || age > FRESH_DAYS) return { state: "stale", ageDays: age };
  return { state: "verified", ageDays: age };
}

export function verificationSummary(o: Pick<Opportunity, "verification">, today: string): FieldSummary[] {
  const v: Partial<Verification> = o.verification ?? {};
  return (Object.keys(FIELD_LABEL) as VerifiedField[]).map((field) => {
    const check = v[field] ?? { status: "unchecked" as const };
    return { field, label: FIELD_LABEL[field], check, ...fieldState(check, today) };
  });
}

/** "Providia Verified" only when the official source, deadline and eligibility all have fresh, confirmed checks. */
export function isProvidiaVerified(o: Pick<Opportunity, "verification" | "trust">, today: string): boolean {
  if (o.trust === "warning") return false;
  const s = verificationSummary(o, today);
  return (["officialSource", "deadline", "eligibility"] as const).every((f) => s.find((x) => x.field === f)?.state === "verified");
}

export function lifecycle(o: Pick<Opportunity, "opens" | "deadline">, today: string, closingSoonDays = 14): Lifecycle {
  const t = dayNo(today);
  if (o.deadline && dayNo(o.deadline) < t) return "closed";
  if (o.opens && dayNo(o.opens) > t) return "upcoming";
  if (o.deadline && dayNo(o.deadline) - t <= closingSoonDays) return "closing-soon";
  return "open";
}
