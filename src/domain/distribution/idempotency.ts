import { createHash } from "node:crypto";
import type { Channel } from "./types";

/**
 * Idempotency key: sha256(version | channel | segment | slot). The SQL function distribution_idempotency_key computes the same
 * value; both are pinned to one test vector (tests/unit/distribution-queue.spec.ts and tests/sql/authority-distribution.sql).
 * A retried run derives the same key, so the unique index makes a second enqueue a no-op.
 */
export function idempotencyKey(versionId: string, channel: Channel, segment: string, slot: string): string {
  return createHash("sha256").update(`${versionId}|${channel}|${segment}|${slot}`, "utf8").digest("hex");
}

/** Exponential backoff in seconds after the Nth failed attempt (1-based): 60, 120, 240 ... capped at 6 hours. Same as the SQL function. */
export function backoffSeconds(attempt: number): number {
  return Math.min(60 * 2 ** Math.max(Math.min(attempt, 20) - 1, 0), 21_600);
}

/** Monday (UTC) of the week containing `date`, as ISO. The weekly email slot. */
export function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

export interface PlannedJob {
  channel: Channel;
  audienceSegment: string;
  scheduleSlot: string;
}

/**
 * Which jobs an asset gets. Items are web pages only. An edition also goes to the social, Telegram and WhatsApp channels (the last
 * three are exported, not sent, until their adapters are connected) and, on the weekly slot, to the digest email.
 */
export function plannedJobs(asset: { kind: "edition" | "newsroom_item"; date: string }): PlannedJob[] {
  const jobs: PlannedJob[] = [{ channel: "web", audienceSegment: "all", scheduleSlot: asset.date }];
  if (asset.kind !== "edition") return jobs;
  jobs.push(
    { channel: "social", audienceSegment: "all", scheduleSlot: asset.date },
    { channel: "telegram", audienceSegment: "all", scheduleSlot: asset.date },
    { channel: "whatsapp", audienceSegment: "all", scheduleSlot: asset.date },
  );
  // The email rides on the weekly-digest consent, so it goes out once a week (Monday, UTC), never daily.
  if (new Date(`${asset.date}T00:00:00Z`).getUTCDay() === 1) jobs.push({ channel: "email", audienceSegment: "digest_subscribers", scheduleSlot: weekStart(asset.date) });
  return jobs;
}
