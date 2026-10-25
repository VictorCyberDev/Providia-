import { backoffSeconds, idempotencyKey } from "@/domain/distribution/idempotency";
import type { ClaimedJob } from "@/domain/distribution/types";
import type { DeliveryCounts, DeliveryState, DistributionStore, EnqueueInput } from "./store";

/**
 * In-memory mirror of the SQL queue semantics (0073), for unit tests of the worker and adapters. Same states, same ownership and
 * attempt rules, same backoff, same indeterminate-lease handling, same per-recipient reservation. It is NOT a substitute for the
 * SQL tests (those prove locking); it exists so the TypeScript above the queue is tested against the same contract.
 */
type Status = "scheduled" | "claimed" | "sent" | "exported" | "skipped" | "retry_wait" | "dead_letter" | "indeterminate";
export interface MemJob {
  id: string;
  input: EnqueueInput;
  key: string;
  status: Status;
  attempts: number;
  maxAttempts: number;
  claimedBy: string | null;
  leaseUntil: number | null;
  nextAttemptAt: number | null;
  lastError: string | null;
  externalId: string | null;
  publicationState: "unpublished" | "published" | "exported" | "not_applicable";
  results: Array<{ attempt: number; outcome: "sent" | "exported" | "skipped" | "failed" | "retry"; error?: string }>;
}

export class MemoryDistributionStore implements DistributionStore {
  readonly jobs = new Map<string, MemJob>();
  readonly deliveries = new Map<string, DeliveryState | "reserved">();
  readonly published = new Set<string>();
  now: () => number;
  private seq = 0;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  async enqueue(i: EnqueueInput) {
    const key = idempotencyKey(i.contentVersionId, i.channel, i.audienceSegment, i.scheduleSlot);
    const existing = [...this.jobs.values()].find((j) => j.key === key);
    if (existing) return { jobId: existing.id, created: false, idempotencyKey: key };
    const id = `job-${++this.seq}`;
    this.jobs.set(id, { id, input: i, key, status: "scheduled", attempts: 0, maxAttempts: i.maxAttempts ?? 5, claimedBy: null, leaseUntil: null, nextAttemptAt: null, lastError: null, externalId: null, publicationState: "unpublished", results: [] });
    return { jobId: id, created: true, idempotencyKey: key };
  }

  async claim(worker: string, limit: number, leaseSeconds: number): Promise<ClaimedJob[]> {
    const t = this.now();
    for (const j of this.jobs.values()) if (j.status === "claimed" && j.leaseUntil !== null && j.leaseUntil < t) {
      j.status = "indeterminate";
      j.claimedBy = null;
      j.leaseUntil = null;
      j.lastError = "lease expired while claimed: the delivery outcome is unknown, so it is not retried automatically";
    }
    const due = [...this.jobs.values()].filter((j) => (j.status === "scheduled" || j.status === "retry_wait") && (j.nextAttemptAt ?? 0) <= t).slice(0, Math.max(1, Math.min(limit, 100)));
    return due.map((j) => {
      j.status = "claimed";
      j.claimedBy = worker;
      j.leaseUntil = t + leaseSeconds * 1000;
      j.attempts++;
      return { id: j.id, contentVersionId: j.input.contentVersionId, channel: j.input.channel, audienceSegment: j.input.audienceSegment, scheduleSlot: j.input.scheduleSlot, payload: j.input.payload, attempt: j.attempts, maxAttempts: j.maxAttempts };
    });
  }

  private owned(jobId: string, worker: string): MemJob {
    const j = this.jobs.get(jobId);
    if (!j) throw new Error("distribution:not_found");
    if (j.status !== "claimed" || j.claimedBy !== worker) throw new Error("distribution:not_claimed");
    return j;
  }

  async complete(i: { jobId: string; worker: string; outcome: "sent" | "exported" | "skipped"; externalId?: string | null }) {
    const j = this.owned(i.jobId, i.worker);
    j.results.push({ attempt: j.attempts, outcome: i.outcome });
    j.status = i.outcome;
    j.externalId = i.externalId ?? null;
    j.claimedBy = null;
    j.leaseUntil = null;
    j.lastError = null;
    j.publicationState = i.outcome === "sent" ? "published" : i.outcome === "exported" ? "exported" : "not_applicable";
  }

  async fail(i: { jobId: string; worker: string; error: string; retryable: boolean }) {
    const j = this.owned(i.jobId, i.worker);
    const retry = i.retryable && j.attempts < j.maxAttempts;
    j.results.push({ attempt: j.attempts, outcome: retry ? "retry" : "failed", error: i.error });
    j.claimedBy = null;
    j.leaseUntil = null;
    j.lastError = i.error;
    if (retry) {
      const wait = backoffSeconds(j.attempts);
      j.status = "retry_wait";
      j.nextAttemptAt = this.now() + wait * 1000;
      return { status: "retry_wait" as const, retryInSeconds: wait };
    }
    j.status = "dead_letter";
    return { status: "dead_letter" as const };
  }

  private dk = (job: string, r: string) => `${job}|${r}`;
  async reserveDelivery(jobId: string, recipient: string) {
    const k = this.dk(jobId, recipient);
    const cur = this.deliveries.get(k);
    if (cur === undefined || cur === "failed") {
      this.deliveries.set(k, "reserved");
      return true;
    }
    return false;
  }
  async markDelivery(jobId: string, recipient: string, state: DeliveryState) {
    this.deliveries.set(this.dk(jobId, recipient), state);
  }
  async deliveryCounts(jobId: string): Promise<DeliveryCounts> {
    const c: DeliveryCounts = { sent: 0, skipped: 0, failed: 0, reserved: 0 };
    for (const [k, v] of this.deliveries) if (k.startsWith(`${jobId}|`)) c[v]++;
    return c;
  }
  async isVersionPublished(versionId: string) {
    return this.published.has(versionId);
  }
}
