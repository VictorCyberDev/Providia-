import { compileChannel } from "@/domain/distribution/channels";
import { toDistributable, type StoredAsset } from "@/domain/distribution/distributable";
import { plannedJobs } from "@/domain/distribution/idempotency";
import type { Channel } from "@/domain/distribution/types";
import type { DistributionStore } from "./store";

export interface EnqueueReport {
  slug: string;
  queued: Array<{ channel: Channel; jobId: string; created: boolean }>;
  /** Channels whose compiled payload broke a constraint. They are NOT queued. */
  rejected: Array<{ channel: Channel; violations: string[] }>;
}

/**
 * Compile an asset version for every channel it is planned for and queue the jobs. Safe to call again for the same version: the
 * idempotency key (version, channel, segment, slot) makes a repeat a no-op that returns the existing job.
 */
export async function enqueueDistribution(store: DistributionStore, asset: StoredAsset, date: string, siteUrl: string): Promise<EnqueueReport> {
  const dist = toDistributable(asset, siteUrl);
  const report: EnqueueReport = { slug: asset.slug, queued: [], rejected: [] };
  for (const job of plannedJobs({ kind: asset.kind, date })) {
    const { payload, violations } = compileChannel(job.channel, dist);
    if (violations.length) {
      report.rejected.push({ channel: job.channel, violations });
      continue;
    }
    const r = await store.enqueue({ contentVersionId: asset.versionId, channel: job.channel, audienceSegment: job.audienceSegment, scheduleSlot: job.scheduleSlot, payload });
    report.queued.push({ channel: job.channel, jobId: r.jobId, created: r.created });
  }
  return report;
}
