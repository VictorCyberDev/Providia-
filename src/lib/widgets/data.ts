import type { Opportunity } from "@/data/types";
import { DOC_TYPES } from "@/data/doc-types";
import type { LearningPath } from "@/domain/learn/path";
import type { WidgetParams, Widget } from "@/domain/partners/widgets";
import { cleanText, slugOk } from "@/domain/partners/widgets";

/**
 * Widget view models (M24). They are built ONLY from public, source-checked data: listings flagged `verified` that are still open, the
 * published curriculum, and counts derived from those listings. Nothing private, nothing per user, nothing provider-supplied that is
 * rendered as a link: every href is a same-site path built from a slug. All text fields here are plain strings; the renderer escapes them.
 * Nothing in this file writes anywhere.
 */
export interface WidgetDeps {
  opportunities: readonly Opportunity[];
  today: string; // ISO date
  paths: readonly LearningPath[];
  courses: ReadonlyArray<{ slug: string; title: string; estimatedHours: number }>;
}

const FUNDING_RANK: Record<string, number> = { full: 0, partial: 1, stipend: 2, travel: 3 };
const FUNDING_LABEL: Record<string, string> = { full: "Fully funded", partial: "Partly funded", stipend: "Stipend", travel: "Travel support" };

export interface OpportunityRow {
  title: string;
  provider: string;
  deadline: string;
  daysLeft: number;
  funding: string;
  amount: string;
  verifiedOn: string;
  path: string;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Verified, still open, not a scam warning. Order: nearest deadline, then title. Plus status or sponsorship never changes this. */
export function openVerified(opps: readonly Opportunity[], today: string): Opportunity[] {
  return opps
    .filter((o) => o.trust === "verified" && o.scamSignals.length === 0 && ISO.test(o.deadline) && o.deadline >= today && slugOk(o.domain?.programmeSlug ?? o.slug))
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.title.localeCompare(b.title));
}

function row(o: Opportunity, today: string): OpportunityRow {
  return {
    title: cleanText(o.title, 140),
    provider: cleanText(o.provider, 80),
    deadline: o.deadline,
    daysLeft: daysBetween(today, o.deadline),
    funding: FUNDING_LABEL[o.funding] ?? "",
    amount: cleanText(o.amountText, 120),
    verifiedOn: ISO.test(o.lastVerified) ? o.lastVerified : "",
    path: `/opportunities/${encodeURIComponent(o.domain?.programmeSlug ?? o.slug)}`,
  };
}

export interface OpportunitiesModel { widget: "opportunities"; rows: OpportunityRow[]; total: number }
export interface FundingModel { widget: "funding"; rows: OpportunityRow[]; total: number; fullyFunded: number }
export interface ReadinessModel { widget: "readiness"; items: Array<{ label: string; count: number }>; basedOn: number }
export interface RoadmapModel {
  widget: "roadmap";
  paths: Array<{ id: string; title: string; steps: number }>;
  selected: null | { id: string; title: string; summary: string; steps: Array<{ slug: string; title: string; hours: number; optional: boolean }>; published: number; total: number };
}
export type WidgetModel = OpportunitiesModel | FundingModel | ReadinessModel | RoadmapModel;

const matches = (o: Opportunity, p: WidgetParams) => (!p.level || o.levels.includes(p.level)) && (!p.field || o.fields.includes(p.field as Opportunity["fields"][number]) || o.fields.includes("any"));

export function buildWidgetModel(widget: Widget, params: WidgetParams, deps: WidgetDeps): WidgetModel {
  const open = openVerified(deps.opportunities, deps.today).filter((o) => matches(o, params));
  switch (widget) {
    case "opportunities":
      return { widget, rows: open.slice(0, params.limit).map((o) => row(o, deps.today)), total: open.length };
    case "funding": {
      const funded = open.filter((o) => o.funding in FUNDING_RANK).sort((a, b) => FUNDING_RANK[a.funding]! - FUNDING_RANK[b.funding]! || a.deadline.localeCompare(b.deadline) || a.title.localeCompare(b.title));
      return { widget, rows: funded.slice(0, params.limit).map((o) => row(o, deps.today)), total: funded.length, fullyFunded: funded.filter((o) => o.funding === "full").length };
    }
    case "readiness": {
      // Counted from the listings themselves: how many open, verified listings ask for each document, using only requirements Providia has confirmed.
      const counts = new Map<string, number>();
      let basedOn = 0;
      for (const o of open) {
        const docs = new Set(o.requirements.filter((r) => r.status === "confirmed").map((r) => r.doc));
        if (!docs.size) continue;
        basedOn++;
        for (const d of docs) counts.set(d, (counts.get(d) ?? 0) + 1);
      }
      const items = [...counts.entries()]
        .map(([doc, count]) => ({ label: cleanText(DOC_TYPES[doc]?.label ?? doc, 80), count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .slice(0, Math.max(params.limit, 5));
      return { widget, items, basedOn };
    }
    case "roadmap": {
      const byCourse = new Map(deps.courses.map((c) => [c.slug, c]));
      const paths = deps.paths.filter((p) => slugOk(p.id)).map((p) => ({ id: p.id, title: cleanText(p.title, 100), steps: p.steps.length }));
      const chosen = params.path ? deps.paths.find((p) => p.id === params.path) : undefined;
      if (!chosen) return { widget, paths: paths.slice(0, Math.max(params.limit, 5)), selected: null };
      const steps = chosen.steps.flatMap((s) => {
        const c = byCourse.get(s.course);
        return c && slugOk(c.slug) ? [{ slug: c.slug, title: cleanText(c.title, 120), hours: c.estimatedHours, optional: Boolean(s.optional) }] : []; // unpublished courses are not listed
      });
      return { widget, paths: [], selected: { id: chosen.id, title: cleanText(chosen.title, 100), summary: cleanText(chosen.summary, 320), steps, published: steps.length, total: chosen.steps.length } };
    }
  }
}
