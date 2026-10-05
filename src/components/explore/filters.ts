import { countryName, isLocalTo, type Field, type Funding, type Level, type Opportunity } from "@/data";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { openToNationality } from "@/data/global";

export type Region = "local" | "africa" | "global";
/** What the Explore tabs filter by: "all" shows every open listing. */
export type RegionTab = Region | "all";
export type DeadlineWindow = "week" | "month" | "any";

export interface Filters {
  levels: Level[];
  fields: Field[];
  funding: Funding[];
  deadline: DeadlineWindow;
  /** Applicant's nationality (ISO code): only awards open to it. "" = any. */
  nationality: string;
  /** Where the award is held (host countries). */
  destinations: string[];
}

export const EMPTY_FILTERS: Filters = { levels: [], fields: [], funding: [], deadline: "any", nationality: "", destinations: [] };

export const LEVEL_OPTS: Array<{ value: Level; label: string }> = [
  { value: "secondary", label: "Secondary" },
  { value: "undergraduate", label: "Undergraduate" },
  { value: "postgraduate", label: "Postgraduate" },
];
export const FIELD_OPTS: Array<{ value: Field; label: string }> = [
  { value: "engineering", label: "Engineering" },
  { value: "computing", label: "Computing" },
  { value: "science", label: "Science" },
  { value: "medicine", label: "Medicine" },
  { value: "law", label: "Law" },
  { value: "business", label: "Business" },
  { value: "arts", label: "Arts" },
];
export const FUNDING_OPTS: Array<{ value: Funding; label: string; chip: string }> = [
  { value: "full", label: "Full", chip: "Full funding" },
  { value: "partial", label: "Partial", chip: "Partial funding" },
  { value: "stipend", label: "Stipend", chip: "Stipend" },
  { value: "travel", label: "Travel", chip: "Travel grant" },
];
export const DEADLINE_OPTS: Array<{ value: DeadlineWindow; label: string; chip: string }> = [
  { value: "week", label: "This week", chip: "Closes this week" },
  { value: "month", label: "This month", chip: "Closes this month" },
  { value: "any", label: "Any time", chip: "Any deadline" },
];

export const REGION_OPTS: Array<{ value: RegionTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "local", label: "Local" },
  { value: "africa", label: "Africa" },
  { value: "global", label: "Global" },
];

/** Local = viewer's country; Africa = the rest of Africa; Global = everywhere else (incl. unknown/online). */
export function regionOf(o: Opportunity, viewer: string): Region {
  if (isLocalTo(o, viewer)) return "local";
  if (o.continent === "africa") return "africa";
  return "global";
}

export function activeCount(f: Filters): number {
  return f.levels.length + f.fields.length + f.funding.length + (f.deadline === "any" ? 0 : 1) + (f.nationality ? 1 : 0) + (f.destinations?.length ?? 0);
}

export function passesFilters(o: Opportunity, f: Filters): boolean {
  if (f.levels.length && !o.levels.some((l) => f.levels.includes(l))) return false;
  if (f.fields.length && !o.fields.includes("any") && !o.fields.some((x) => f.fields.includes(x))) return false;
  if (f.funding.length && !f.funding.includes(o.funding)) return false;
  if (!openToNationality(o, f.nationality ?? "")) return false;
  if (f.destinations?.length && !f.destinations.includes(o.country)) return false;
  const d = daysLeft(o.deadline);
  if (f.deadline === "week" && d > 7) return false;
  if (f.deadline === "month" && d > 31) return false;
  return true;
}

export function matchesQuery(o: Opportunity, q: string): boolean {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const hay = [o.title, o.summary, o.provider, o.amountText, o.fields.join(" "), o.levels.join(" "), countryName(o.country), o.continent].join(" ").toLowerCase();
  return terms.every((t) => hay.includes(t));
}

export function regionHeader(region: RegionTab, n: number, viewer: string): string {
  const where = region === "all" ? "for you" : region === "local" ? `in ${countryName(viewer)}` : region === "africa" ? "across Africa" : "worldwide";
  return `${n} open ${where} · sorted by match`;
}

/** Plain-language description for the empty state, e.g. "Law + Postgraduate this week". */
export function describeFilters(f: Filters): string {
  const bits = [
    ...f.fields.map((x) => FIELD_OPTS.find((o) => o.value === x)?.label ?? x),
    ...f.levels.map((x) => LEVEL_OPTS.find((o) => o.value === x)?.label ?? x),
    ...f.funding.map((x) => FUNDING_OPTS.find((o) => o.value === x)?.chip ?? x),
    ...(f.nationality ? [`open to ${countryName(f.nationality)} citizens`] : []),
    ...(f.destinations ?? []).map((x) => `in ${countryName(x)}`),
  ];
  const when = f.deadline === "week" ? " this week" : f.deadline === "month" ? " this month" : "";
  return `${bits.join(" + ") || "these filters"}${when}`;
}
