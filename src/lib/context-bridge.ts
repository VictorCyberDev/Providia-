import type { Opportunity } from "@/data/types";
import { buildUserContext } from "@/domain/context/build";
import type { ProvidiaUserContext } from "@/domain/context/types";
import { applicationReadiness, nextBestAction, type ActiveApplication, type NextBestAction } from "@/domain/actions/nba";
import { resolveRequirements } from "@/domain/requirements/resolver";
import type { ApplicationLike, EvidenceRecord, OpportunityLike, ResolvedRequirement } from "@/domain/requirements/types";
import { DEMO_TODAY } from "@/data";
import { daysUntil } from "@/lib/format";
import type { Application, State, VaultDoc } from "@/lib/store";

/**
 * The only place the legacy store/catalogue shapes are adapted to the Context Engine's domain shapes.
 * Components call these; they never reach into country rules themselves.
 */
export function contextFromState(s: Pick<State, "profile" | "saved" | "applications" | "vault">, detectedCountry?: string | null): ProvidiaUserContext {
  return buildUserContext({
    profile: s.profile,
    saved: s.saved as unknown as Array<string | { oppId?: string; id?: string }>,
    applications: s.applications,
    vault: s.vault,
    environment: { detectedCountry, ...(typeof Intl !== "undefined" ? { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}) },
  });
}

export function opportunityLike(o: Opportunity): OpportunityLike {
  return {
    id: o.id, title: o.title, country: o.country, deadline: o.deadline, officialUrl: o.officialUrl, lastVerified: o.lastVerified,
    ...(o.minCgpa ? { minCgpa: o.minCgpa } : {}),
    requirements: o.requirements,
    ...(o.statementPrompt ? { statementPrompt: o.statementPrompt } : {}),
    ...(o.sources ? { sources: o.sources } : {}),
    ...(o.transcriptPolicy ? { transcriptPolicy: o.transcriptPolicy } : {}),
  };
}

export const evidenceFromVault = (vault: VaultDoc[]): EvidenceRecord[] => vault.map((d) => ({ id: d.id, type: d.type }));

export function applicationLike(a: Application): ApplicationLike {
  return { id: a.id, oppId: a.oppId, status: a.status, checklist: a.checklist, ...(a.attachments ? { attachments: a.attachments } : {}), statement: a.statement ? { text: a.statement.text, savedAt: a.statement.savedAt } : null, letterIds: a.letterIds };
}

export function resolveForApplication(s: Pick<State, "profile" | "saved" | "applications" | "vault" | "cv" | "letters">, o: Opportunity, app: Application | null, detectedCountry?: string | null): ResolvedRequirement[] {
  return resolveRequirements({
    userContext: contextFromState(s, detectedCountry),
    opportunity: opportunityLike(o),
    application: app ? applicationLike(app) : null,
    evidence: { documents: evidenceFromVault(s.vault), cvExists: Boolean(s.cv?.name?.trim()) },
  });
}

/** Everything Home needs to answer "what should I do now?", from the store and the catalogue. */
export function nextStepFor(
  s: Pick<State, "profile" | "saved" | "applications" | "vault" | "cv" | "letters">,
  lookup: (id: string) => Opportunity | undefined,
  strongest?: { oppId: string; title: string; pct: number } | null,
  today: string = DEMO_TODAY,
): { next: NextBestAction; ctx: ProvidiaUserContext } {
  const ctx = contextFromState(s);
  const apps: ActiveApplication[] = [];
  for (const a of s.applications) {
    const o = lookup(a.oppId);
    if (!o) continue;
    apps.push({
      appId: a.id, oppId: o.id, title: o.title, daysLeft: daysUntil(o.deadline, new Date(`${today}T00:00:00Z`)),
      submitted: a.status === "submitted" || a.status === "decision", officialUrl: o.officialUrl,
      resolved: resolveForApplication(s, o, a),
    });
  }
  const saved: Array<{ oppId: string; title: string; daysLeft: number }> = [];
  const started = new Set(s.applications.map((a) => a.oppId));
  for (const entry of s.saved as unknown as Array<string | { oppId?: string; id?: string }>) {
    const id = typeof entry === "string" ? entry : (entry.oppId ?? entry.id ?? "");
    const o = id ? lookup(id) : undefined;
    if (o && !started.has(o.id)) saved.push({ oppId: o.id, title: o.title, daysLeft: daysUntil(o.deadline, new Date(`${today}T00:00:00Z`)) });
  }
  return { next: nextBestAction({ context: ctx, applications: apps, saved, strongestMatch: strongest ?? null }), ctx };
}

export { applicationReadiness };
