import type { Channel, ChannelPayload, ClaimedJob } from "@/domain/distribution/types";

/**
 * The queue's persistence port. The real implementation (below) is thin: every rule (claim ownership, SKIP LOCKED, idempotency,
 * backoff, dead letter, indeterminate leases, per-recipient reservation) lives in the SQL functions of migration 0073 and is proved by
 * tests/sql/authority-distribution.sql and tests/sql/authority-concurrency.sh. memory-store.ts mirrors the same semantics for
 * unit-testing the worker and the adapters without a database.
 */
export interface EnqueueInput {
  contentVersionId: string;
  channel: Channel;
  audienceSegment: string;
  scheduleSlot: string;
  payload: ChannelPayload;
  scheduledFor?: string;
  maxAttempts?: number;
}
export interface DeliveryCounts {
  sent: number;
  skipped: number;
  failed: number;
  reserved: number;
}
export type DeliveryState = "sent" | "failed" | "skipped";

export interface DistributionStore {
  enqueue(i: EnqueueInput): Promise<{ jobId: string; created: boolean; idempotencyKey: string }>;
  claim(worker: string, limit: number, leaseSeconds: number): Promise<ClaimedJob[]>;
  complete(i: { jobId: string; worker: string; outcome: "sent" | "exported" | "skipped"; externalId?: string | null; metrics?: Record<string, unknown> }): Promise<void>;
  fail(i: { jobId: string; worker: string; error: string; retryable: boolean }): Promise<{ status: "retry_wait" | "dead_letter"; retryInSeconds?: number }>;
  reserveDelivery(jobId: string, recipient: string): Promise<boolean>;
  markDelivery(jobId: string, recipient: string, state: DeliveryState, reason?: string | null, externalId?: string | null): Promise<void>;
  deliveryCounts(jobId: string): Promise<DeliveryCounts>;
  isVersionPublished(versionId: string): Promise<boolean>;
}

type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
interface Db {
  rpc: Rpc;
  from(table: string): { select(cols: string): { eq(col: string, v: string): PromiseLike<{ data: unknown; error: { message: string } | null }> } };
}

const unwrap = <T>(r: { data: unknown; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

/** The Supabase-backed store. `db` is adminDb() (service role, server only). */
export function supabaseStore(db: Db): DistributionStore {
  return {
    async enqueue(i) {
      const r = unwrap<{ jobId: string; created: boolean; idempotencyKey: string }>(
        await db.rpc("distribution_enqueue", { p: { content_version_id: i.contentVersionId, channel: i.channel, audience_segment: i.audienceSegment, schedule_slot: i.scheduleSlot, payload: i.payload, scheduled_for: i.scheduledFor, max_attempts: i.maxAttempts } }),
      );
      return r;
    },
    async claim(worker, limit, leaseSeconds) {
      const rows = unwrap<Array<{ id: string; contentVersionId: string; channel: Channel; audienceSegment: string; scheduleSlot: string; payload: ChannelPayload; attempt: number; maxAttempts: number }>>(
        await db.rpc("distribution_claim", { p_worker: worker, p_limit: limit, p_lease_seconds: leaseSeconds }),
      );
      return rows.map((r) => ({ id: r.id, contentVersionId: r.contentVersionId, channel: r.channel, audienceSegment: r.audienceSegment, scheduleSlot: r.scheduleSlot, payload: r.payload, attempt: r.attempt, maxAttempts: r.maxAttempts }));
    },
    async complete(i) {
      unwrap(await db.rpc("distribution_complete", { p: { job_id: i.jobId, worker: i.worker, outcome: i.outcome, external_id: i.externalId ?? null, metrics: i.metrics ?? {} } }));
    },
    async fail(i) {
      const r = unwrap<{ status: "retry_wait" | "dead_letter"; retryInSeconds?: number }>(await db.rpc("distribution_fail", { p: { job_id: i.jobId, worker: i.worker, error: i.error.slice(0, 1000), retryable: i.retryable } }));
      return { status: r.status, retryInSeconds: r.retryInSeconds };
    },
    async reserveDelivery(jobId, recipient) {
      return unwrap<boolean>(await db.rpc("distribution_reserve_delivery", { p_job: jobId, p_recipient: recipient }));
    },
    async markDelivery(jobId, recipient, state, reason, externalId) {
      unwrap(await db.rpc("distribution_mark_delivery", { p_job: jobId, p_recipient: recipient, p_state: state, p_reason: reason ?? null, p_external: externalId ?? null }));
    },
    async deliveryCounts(jobId) {
      const rows = unwrap<Array<{ state: string }>>(await db.from("distribution_deliveries").select("state").eq("job_id", jobId));
      const c: DeliveryCounts = { sent: 0, skipped: 0, failed: 0, reserved: 0 };
      for (const r of rows ?? []) if (r.state in c) c[r.state as keyof DeliveryCounts]++;
      return c;
    },
    async isVersionPublished(versionId) {
      const rows = unwrap<Array<{ status: string }>>(await db.from("growth_content_versions").select("status").eq("id", versionId));
      return rows?.[0]?.status === "published";
    },
  };
}
