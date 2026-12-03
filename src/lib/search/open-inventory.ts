import type { Opportunity } from "../../data/types";

const isIsoDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value;
};
export const currentUtcDay = () => new Date().toISOString().slice(0, 10);

/** Date-only catalogue windows are inclusive; the official site governs the exact closing instant. */
export function isOpenCatalogueCycle(o: Pick<Opportunity, "trust" | "opens" | "deadline">, asOf = currentUtcDay()): boolean {
  return o.trust !== "warning" && isIsoDay(o.deadline) && o.deadline >= asOf
    && (!o.opens || (isIsoDay(o.opens) && o.opens <= asOf));
}

/** A host country is not proof of applicant eligibility. */
export function acceptsApplicantCountry(o: Pick<Opportunity, "eligibility">, country: string): boolean {
  return o.eligibility.countries === "any" || o.eligibility.countries.includes(country);
}
