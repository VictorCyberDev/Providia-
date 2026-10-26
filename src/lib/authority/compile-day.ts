import { persistPayload } from "@/domain/authority/assemble";
import { planAsset } from "@/domain/authority/plan";
import type { AssetDraft, AssetPlan, ExistingAsset } from "@/domain/authority/types";
import type { StoredAsset } from "@/domain/distribution/distributable";
import { compileNewsroom, type NewsroomResult } from "@/domain/today/edition";
import type { DemandInput, NewsroomInput } from "@/domain/today/types";
import { enqueueDistribution, type EnqueueReport } from "@/lib/distribution/enqueue";
import type { DistributionStore } from "@/lib/distribution/store";
import type { AuthorityPort, PersistResult } from "./store";
import { loadNewsroomInput } from "@/lib/today/source";

/**
 * One idempotent compile of a day (M20/M21): compile the newsroom from verified data, let the pure planner decide create / update /
 * skip for every asset, persist what it allows (the database refuses unsourced or untraced content as a second guard), record the
 * edition in the archive index and queue distribution jobs for what changed. Running it again for the same date and data changes
 * nothing: planner says skip or persistence says noop, and the job idempotency keys are unchanged.
 */
export interface CompileDayReport {
  date: string;
  dryRun: boolean;
  noNews: boolean;
  counts: NewsroomResult["edition"]["counts"];
  rejected: NewsroomResult["rejected"];
  assets: Array<{ slug: string; franchise: string; decision: AssetPlan["decision"]; reasons: string[]; persisted: PersistResult["action"] | null }>;
  distribution: EnqueueReport[];
  demandNote: string | null;
}

export interface CompileDayDeps {
  /** Persistence port: `supabasePort(adminDb())` in production, an in-memory port in tests. */
  port: AuthorityPort;
  store: DistributionStore;
  siteUrl: string;
  dryRun?: boolean;
  demand?: { demand: DemandInput[]; note: string | null };
  /** Override the input (tests). */
  input?: NewsroomInput;
}

const stored = (d: AssetDraft, r: PersistResult): StoredAsset => ({
  slug: d.slug, versionId: r.versionId, version: r.version, kind: d.kind, franchise: d.franchise, title: d.headline.text, summary: d.summary.text, updatedOn: d.updatedOn, blocks: d.blocks,
});

/**
 * Items the planner would NOT give a page of their own (a keyword duplicate of another page, a canonical asset under a different slug,
 * a retired canonical asset). The edition must not link to a page that will not exist, so these are compiled out of it.
 */
export function pagelessItems(result: NewsroomResult, existing: readonly ExistingAsset[]): Array<{ slug: string; reasons: string[] }> {
  return result.items.flatMap((it) => {
    const p = planAsset(it.draft, existing);
    const hasPage = p.decision !== "skip" || (p.targetSlug === it.draft.slug && existing.some((e) => e.slug === it.draft.slug && e.status === "active"));
    return hasPage ? [] : [{ slug: it.draft.slug, reasons: p.reasons }];
  });
}

export async function compileDay(date: string, deps: CompileDayDeps): Promise<CompileDayReport> {
  const input = deps.input ?? loadNewsroomInput(date, deps.demand?.demand ?? []);
  const existing = await deps.port.loadExisting(); // a dry run plans against what really exists; it only skips the writes
  let result = compileNewsroom(input);
  const pageless = pagelessItems(result, existing);
  if (pageless.length) result = compileNewsroom(input, { exclude: new Set(pageless.map((x) => x.slug)) });
  const report: CompileDayReport = { date, dryRun: Boolean(deps.dryRun), noNews: result.edition.noNews, counts: result.edition.counts, rejected: result.rejected, assets: [], distribution: [], demandNote: deps.demand?.note ?? null };

  // items first (the edition's index cites their facts), the edition last
  const drafts: AssetDraft[] = [...result.items.map((i) => i.draft), result.edition.draft];
  let editionIds: { assetId: string; versionId: string } | null = null;
  for (const draft of drafts) {
    const plan = planAsset(draft, existing);
    let persisted: PersistResult | null = null;
    if (!deps.dryRun && plan.decision !== "skip") {
      persisted = await deps.port.persist(persistPayload(draft, { siteUrl: deps.siteUrl }));
      existing.push({ slug: draft.slug, entityKey: draft.entityKey, topicKey: draft.topicKey, kind: draft.kind, status: "active", headline: draft.headline.text, latest: { version: persisted.version, contentHash: null, published: true, factRefs: draft.facts.map((f) => ({ ref: f.ref, fingerprint: f.fingerprint })) } });
    }
    report.assets.push({ slug: draft.slug, franchise: draft.franchise, decision: plan.decision, reasons: plan.reasons, persisted: persisted?.action ?? null });
    if (deps.dryRun) continue;
    if (draft.kind === "edition") {
      const live = persisted ?? (plan.decision === "skip" && plan.targetSlug === draft.slug ? await deps.port.readPublished(draft.slug) : null);
      if (live) editionIds = { assetId: live.assetId, versionId: live.versionId };
    }
    if (persisted && persisted.action !== "noop") report.distribution.push(await enqueueDistribution(deps.store, stored(draft, persisted), date, deps.siteUrl));
  }
  if (!deps.dryRun && editionIds?.assetId) {
    await deps.port.recordEdition({
      date, assetId: editionIds.assetId, versionId: editionIds.versionId, noNews: result.edition.noNews, itemCount: result.items.length,
      sectionCounts: Object.fromEntries(result.edition.sections.map((s) => [s.id, s.slugs.length])),
    });
  }
  if (!deps.dryRun) {
    await deps.port.recordRun(date, { counts: report.counts, noNews: report.noNews, rejected: report.rejected.length, assets: report.assets.length });
  }
  return report;
}
