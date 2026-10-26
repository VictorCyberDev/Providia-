import { getOpportunity, isWarning } from "@/data";
import type { Opportunity } from "@/data/types";
import { assessCareerMatch, type CareerMatch, type CareerProfile } from "@/domain/launch/match";
import { nextBestLaunchAction } from "@/domain/launch/nba";
import { hasDeadline, toCareerOpportunity, type CareerOpportunity } from "@/domain/launch/opportunity";
import type { FundingCandidate, TwinApplication, TwinFit, TwinInput, TwinNotice, TwinSavedOpportunity } from "@/domain/twin";
import { bestMatches, matchBlockers, nextBestActionDetailed, profileStrength } from "@/components/home/derive";
import { intelProfileOf } from "@/lib/intel/profile";
import { nbaApplication, osPlanFor, readinessFor } from "@/lib/launch/application";
import { daysUntil } from "@/lib/format";
import { PRIORITY_LABEL } from "@/lib/trust-glossary";
import type { Application, CvDoc, LetterDraft, Profile, VaultDoc } from "@/lib/store";
import type { TwinServerPayload } from "./payload";

/**
 * Builds the Twin's input from the learner's OWN device state plus the server payload. Pure: no network, no storage, no clock (the caller
 * passes `now` and `today`). The Twin runs in the browser because saved items, applications, the vault and the profile live in the learner's
 * own store (the same reason the Launch page matches in the browser); nothing here is sent anywhere.
 */
export interface TwinStore {
  profile: Profile;
  vault: VaultDoc[];
  applications: Application[];
  letters: LetterDraft[];
  saved: string[];
  hidden: string[];
  cv: CvDoc | undefined;
  personalise: boolean;
  notices: Array<{ id: string; at: number; kind: TwinNotice["kind"]; title: string; href?: string }>;
  fullName: string | null;
}

const iso = (ms: number | null | undefined): string | null => (typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);

const daysFor = (o: Pick<Opportunity, "deadline">, today: string): number | null => (hasDeadline(o) ? daysUntil(o.deadline, new Date(`${today}T00:00:00Z`)) : null);
const deadlineOf = (o: Pick<Opportunity, "deadline">): string | null => (hasDeadline(o) ? o.deadline.slice(0, 10) : null);

const careerKind = (o: Opportunity): CareerOpportunity | null => toCareerOpportunity(o);

const CAREER_LABEL: Partial<Record<CareerMatch["bucket"], string>> = { "qualified-now": "Qualified now", "almost-there": "Almost there" };

export function buildTwinInput({ server, store, now, today }: { server: TwinServerPayload; store: TwinStore; now: Date; today: string }): TwinInput {
  const ready = server.account === "ready" ? server : null;
  const ctx = { vault: store.vault, letters: store.letters, cv: store.cv, today };

  // --- applications and saved items (device state, joined to the public catalogue)
  const applications: TwinApplication[] = store.applications.flatMap((a) => {
    const o = getOpportunity(a.oppId);
    if (!o || isWarning(o)) return [];
    const c = careerKind(o);
    const plan = osPlanFor(o, a, ctx);
    const known = o.requirements.length > 0;
    return [
      {
        id: a.id,
        oppId: a.oppId,
        title: o.shortTitle || o.title,
        kindLabel: c?.kindLabel ?? "Funding",
        track: c ? ("career" as const) : ("funding" as const),
        status: a.status,
        daysLeft: daysFor(o, today),
        deadline: deadlineOf(o),
        requirementsDone: known ? plan.requirementsDone : null,
        requirementsTotal: known ? plan.requirementsTotal : null,
        nextStep: plan.next.label,
        href: `/app/applications/${a.id}`,
        createdAt: iso(a.createdAt),
        submittedAt: iso(a.submittedAt),
      },
    ];
  });
  const started = new Set(store.applications.map((a) => a.oppId));
  const saved: TwinSavedOpportunity[] = store.saved.flatMap((id) => {
    if (started.has(id)) return [];
    const o = getOpportunity(id);
    if (!o || isWarning(o)) return [];
    return [{ id, title: o.shortTitle || o.title, href: `/app/s/${o.slug}`, track: careerKind(o) ? ("career" as const) : ("funding" as const), daysLeft: daysFor(o, today), deadline: deadlineOf(o) }];
  });

  // --- funding module: the home page's own rule, with its kind and urgency kept. When Career launch is available it owns career-kind
  // opportunities, so the funding rule looks only at the rest and the learner is never given two answers about the same opportunity.
  const blockers = matchBlockers(store.profile);
  const fundingOnly = (id: string) => {
    const o = getOpportunity(id);
    return !ready || !o || !careerKind(o);
  };
  const detail = blockers.length
    ? null
    : nextBestActionDetailed({ profile: store.profile, vault: store.vault, letters: store.letters, cv: store.cv, personalise: store.personalise, saved: store.saved.filter(fundingOnly), applications: store.applications.filter((a) => fundingOnly(a.oppId)) }, today);
  const funding: FundingCandidate | null = detail
    ? {
        kind: detail.kind,
        title: detail.title,
        cta: detail.cta,
        href: detail.href,
        reason: detail.reason ?? null,
        urgent: detail.urgent,
        external: Boolean(detail.external),
        oppId: detail.oppId,
        daysLeft: detail.daysLeft,
        hasApplication: detail.hasApplication,
        ...(detail.startOppId ? { startOppId: detail.startOppId } : {}),
        ...(detail.thenPath ? { thenPath: detail.thenPath } : {}),
      }
    : null;

  // --- opportunities that fit: scholarships by M7 private priority, careers by the launch matcher (separately, never blended)
  const fits: TwinFit[] = [];
  const applied = new Set(store.applications.map((a) => a.oppId));
  if (!blockers.length) {
    for (const m of bestMatches(store.profile, store.personalise, store.hidden)) {
      if (applied.has(m.o.id) || (ready && careerKind(m.o))) continue;
      if (m.priority.band !== "focus-first" && m.priority.band !== "worth-reviewing") continue;
      fits.push({ id: m.o.id, slug: m.o.slug, title: m.o.title, href: `/app/s/${m.o.slug}`, track: "funding", label: PRIORITY_LABEL[m.priority.band], basis: "m7-priority", strong: m.priority.band === "focus-first", daysLeft: daysFor(m.o, today), deadline: deadlineOf(m.o), why: m.priority.reasons.slice(0, 3) });
    }
  }

  // --- career launch: the same matcher and combined NBA the Launch page runs, over this learner's evidence
  let launch: TwinInput["launch"] = null;
  if (ready) {
    const name = (id: string) => ready.skillNames[id] ?? id;
    const careers = ready.careerOpportunities.flatMap((o) => {
      const c = toCareerOpportunity(o);
      return c ? [c] : [];
    });
    const careerProfile: CareerProfile = { intel: intelProfileOf(store.profile, store.personalise), facts: ready.profile.facts, prefs: ready.profile.prefs, evidence: ready.evidence };
    const matches = careers.map((c) => {
      const app = store.applications.find((a) => a.oppId === c.o.id) ?? null;
      return { c, match: assessCareerMatch({ c, profile: careerProfile, today, readiness: readinessFor(c.o, app, ctx), skillName: name }) };
    });
    const byId = new Map(careers.map((c) => [c.o.id, c]));
    launch = nextBestLaunchAction({
      today,
      goal: ready.goal,
      diagnosis: ready.diagnosis,
      catalog: ready.catalog,
      evidence: ready.evidence,
      enrollments: ready.enrollments,
      opportunities: matches,
      saved: store.saved,
      applications: store.applications.flatMap((a) => {
        const c = byId.get(a.oppId);
        return c ? [nbaApplication(c, a, ctx, ready.interviewIn[c.o.id] ?? false)] : [];
      }),
      interviews: ready.interviews,
      skillName: name,
    });
    for (const { c, match } of matches) {
      const label = CAREER_LABEL[match.bucket];
      if (!label || !match.lifecycle.open || applied.has(c.o.id)) continue;
      const why = [match.eligibility.reasons[0]?.text, ...match.qualification.reasons].filter((x): x is string => Boolean(x)).slice(0, 3);
      fits.push({ id: c.o.id, slug: c.o.slug, title: c.o.title, href: `/app/s/${c.o.slug}`, track: "career", label, basis: "career-match", strong: match.bucket === "qualified-now", daysLeft: match.priority?.daysLeft ?? daysFor(c.o, today), deadline: deadlineOf(c.o), why });
    }
  }

  const strength = profileStrength(store.profile, store.vault);
  return {
    now: now.toISOString(),
    today,
    account: server.account,
    firstName: (store.fullName ?? "").split(" ")[0] || null,
    profile: { blockers, strengthPct: strength.pct, missing: strength.missing.map((m) => ({ label: m.label, href: m.href })) },
    career: ready ? { goal: ready.goal, diagnosis: ready.diagnosis, change: ready.career.change, lastSnapshotAt: ready.career.lastSnapshotAt } : null,
    evidence: ready?.evidence ?? [],
    skillNames: ready?.skillNames ?? {},
    courseTitles: ready?.courseTitles ?? {},
    learning: ready?.learning ?? null,
    interviews: ready?.interviews ?? null,
    launch,
    funding,
    applications,
    saved,
    fits,
    rows: ready?.rows ?? [],
    notices: store.notices.flatMap((n) => {
      const at = iso(n.at);
      return at ? [{ id: n.id, at, kind: n.kind, title: n.title, ...(n.href ? { href: n.href } : {}) }] : [];
    }),
    todayEdition: server.todayEdition,
  };
}
