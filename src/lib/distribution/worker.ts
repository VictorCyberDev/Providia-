import type { Channel, ChannelAdapter, ClaimedJob, DeliveryOutcome } from "@/domain/distribution/types";
import type { DistributionStore } from "./store";

/**
 * The distribution worker (M22). Claims due jobs (the store guarantees one owner per job), hands each to its channel adapter, and
 * records what the adapter REPORTS. It never records a send that did not happen:
 *   sent      only when the adapter says a provider accepted it
 *   exported  when the adapter produced a ready-to-send payload and sent nothing (adapter not connected)
 *   retry     transient failure: bounded retries with backoff, then dead letter (decided by the store)
 *   failed    permanent failure: dead letter at once
 * If recording the outcome itself fails after a real send, the job stays claimed, its lease expires into `indeterminate` and it is
 * NOT retried: a possible double send is worse than a missed one that an operator can see and requeue by hand.
 */
export interface WorkerReport {
  claimed: number;
  sent: number;
  exported: number;
  skipped: number;
  retried: number;
  deadLettered: number;
  recordFailed: number;
  jobs: Array<{ id: string; channel: Channel; outcome: DeliveryOutcome["kind"] | "adapter_missing" | "adapter_threw"; note?: string }>;
}

export interface WorkerDeps {
  store: DistributionStore;
  adapters: Partial<Record<Channel, ChannelAdapter>>;
  worker: string;
  limit?: number;
  leaseSeconds?: number;
}

/** Error text safe to store: no URLs with tokens, bounded. */
const safe = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/https?:\/\/\S+/g, "[url]").replace(/bot\d+:[A-Za-z0-9_-]+/g, "[token]").slice(0, 300);

export async function runDistribution(deps: WorkerDeps): Promise<WorkerReport> {
  const report: WorkerReport = { claimed: 0, sent: 0, exported: 0, skipped: 0, retried: 0, deadLettered: 0, recordFailed: 0, jobs: [] };
  const jobs: ClaimedJob[] = await deps.store.claim(deps.worker, deps.limit ?? 10, deps.leaseSeconds ?? 300);
  report.claimed = jobs.length;
  for (const job of jobs) {
    const adapter = deps.adapters[job.channel];
    let outcome: DeliveryOutcome;
    let marker: WorkerReport["jobs"][number]["outcome"];
    if (!adapter) {
      outcome = { kind: "failed", error: `no adapter for channel ${job.channel}` };
      marker = "adapter_missing";
    } else {
      try {
        outcome = await adapter.deliver(job);
        marker = outcome.kind;
      } catch (e) {
        outcome = { kind: "retry", error: safe(e) };
        marker = "adapter_threw";
      }
    }
    try {
      switch (outcome.kind) {
        case "sent":
          await deps.store.complete({ jobId: job.id, worker: deps.worker, outcome: "sent", externalId: outcome.externalId, metrics: outcome.metrics });
          report.sent++;
          break;
        case "exported":
          await deps.store.complete({ jobId: job.id, worker: deps.worker, outcome: "exported", metrics: { note: outcome.note, ...outcome.metrics } });
          report.exported++;
          break;
        case "skipped":
          await deps.store.complete({ jobId: job.id, worker: deps.worker, outcome: "skipped", metrics: { reason: outcome.reason } });
          report.skipped++;
          break;
        case "retry":
        case "failed": {
          const r = await deps.store.fail({ jobId: job.id, worker: deps.worker, error: outcome.error, retryable: outcome.kind === "retry" });
          if (r.status === "dead_letter") report.deadLettered++;
          else report.retried++;
          break;
        }
      }
      report.jobs.push({ id: job.id, channel: job.channel, outcome: marker, note: "note" in outcome ? outcome.note : "error" in outcome ? outcome.error : undefined });
    } catch (e) {
      report.recordFailed++;
      report.jobs.push({ id: job.id, channel: job.channel, outcome: marker, note: `outcome could not be recorded: ${safe(e)}` });
    }
  }
  return report;
}
