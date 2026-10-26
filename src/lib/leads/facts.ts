import type { Opportunity } from "@/data/types";
import type { LeadFacts, Outcome } from "@/domain/leads/qualification";
import { programmeCanonicalPath, programmeSlugOf } from "@/lib/search";
import { call, type Rpc } from "@/lib/partners/rpc";

/**
 * Gathers everything the qualification needs. The catalogue half comes from the deployed listings (attributed to a provider only by its
 * permanent identity, never by name); the rest comes from one database read model. Nothing is guessed: a measure that cannot be reported is null.
 */
const DAY = 86_400_000;
const openToNigeria = (o: Opportunity) => o.eligibility.countries === "any" || o.eligibility.countries.includes("NG");

export function catalogueSummary(opps: Opportunity[], providerId: string, today: string) {
  const mine = opps.filter((o) => o.domain?.providerId === providerId && o.trust === "verified" && o.scamSignals.length === 0 && o.deadline >= today);
  const t = Date.parse(today);
  return {
    mine,
    catalogue: {
      verifiedOpen: mine.length,
      openToNigeria: mine.filter(openToNigeria).length,
      closingWithin60d: mine.filter((o) => Date.parse(o.deadline) - t <= 60 * DAY).length,
      lastVerified: mine.map((o) => o.lastVerified).filter(Boolean).sort().at(-1) ?? null,
      programmes: new Set(mine.map(programmeSlugOf)).size,
    },
    paths: [...new Set(mine.map((o) => programmeCanonicalPath(o)))],
  };
}

interface DbFacts {
  history: { cycles: number; years: number[]; firstSeen: string | null };
  demand: { days: number; visitorDays: number | null; saves: number | null; applyStarts: number | null };
  contact: { id: number; kind: "email" | "form_url" | "phone"; blocker: string } | null;
  relationship: { priorOutreach: number; lastOutcome: Outcome; lastOutcomeAt: string | null; suppressed: boolean; openOutreach: boolean; widgetActive: boolean };
}

export async function gatherFacts(rpc: Rpc, opps: Opportunity[], provider: { id: string; name: string }, today: string): Promise<LeadFacts> {
  const { catalogue, paths } = catalogueSummary(opps, provider.id, today);
  const db = await call<DbFacts>(rpc, "leads_provider_facts", { p_provider: provider.id, p_paths: paths, p_days: 30 });
  return { asOf: today, provider, contact: db.contact, catalogue, history: { ...db.history, years: [...db.history.years].sort() }, demand: db.demand, relationship: db.relationship };
}

/** Providers worth assessing: they have at least one verified open opportunity open to our core audience. Everyone else is not a lead whatever else is true. */
export function candidateProviders(opps: Opportunity[], today: string): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>();
  for (const o of opps) {
    const id = o.domain?.providerId;
    if (!id || seen.has(id)) continue;
    const s = catalogueSummary(opps, id, today);
    if (s.catalogue.verifiedOpen >= 1 && s.catalogue.openToNigeria >= 1) seen.set(id, o.provider);
  }
  return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
