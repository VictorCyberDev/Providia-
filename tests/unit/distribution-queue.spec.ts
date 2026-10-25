import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { backoffSeconds, idempotencyKey, plannedJobs, weekStart } from "../../src/domain/distribution/idempotency";
import { toDistributable, type StoredAsset } from "../../src/domain/distribution/distributable";
import { compileChannel } from "../../src/domain/distribution/channels";
import type { Channel, ChannelAdapter, DeliveryOutcome } from "../../src/domain/distribution/types";
import { compileNewsroom } from "../../src/domain/today/edition";
import { enqueueDistribution } from "../../src/lib/distribution/enqueue";
import { MemoryDistributionStore } from "../../src/lib/distribution/memory-store";
import { runDistribution } from "../../src/lib/distribution/worker";
import { BUSY_DAY, input } from "./authority-fixture";

const VERSION = "00000000-0000-0000-0000-000000000001";
const result = compileNewsroom(input(BUSY_DAY));
const d = result.edition.draft;
const asset: StoredAsset = { slug: d.slug, versionId: VERSION, version: 1, kind: "edition", franchise: d.franchise, title: d.headline.text, summary: d.summary.text, updatedOn: d.updatedOn, blocks: JSON.parse(JSON.stringify(d.blocks)) as StoredAsset["blocks"] };
const payloadFor = (c: Channel) => compileChannel(c, toDistributable(asset, "https://providia.app")).payload;

const adapter = (channel: Channel, fn: () => DeliveryOutcome | Promise<DeliveryOutcome>): ChannelAdapter => ({ channel, status: () => ({ connected: true, note: null }), deliver: async () => fn() });
const clockStore = () => {
  let t = 1_000_000;
  const store = new MemoryDistributionStore(() => t);
  return { store, tick: (ms: number) => (t += ms) };
};

test.describe("distribution: idempotency key and backoff are pinned to the SQL twin", () => {
  test("key vector equals tests/sql/authority-distribution.sql", () => {
    const k = idempotencyKey("00000000-0000-0000-0000-000000000001", "email", "digest_subscribers", "2026-10-25");
    expect(k).toBe("0f253bd72bb3ca61b8a0ba8a26dd328020ef2da2c6de890b12c98d473c4be6ab");
    expect(readFileSync("tests/sql/authority-distribution.sql", "utf8")).toContain(k);
  });

  test("the key changes with every component and with nothing else", () => {
    const base = idempotencyKey(VERSION, "web", "all", "2026-10-25");
    expect(idempotencyKey(VERSION, "web", "all", "2026-10-25")).toBe(base);
    expect(idempotencyKey("00000000-0000-0000-0000-000000000002", "web", "all", "2026-10-25")).not.toBe(base);
    expect(idempotencyKey(VERSION, "email", "all", "2026-10-25")).not.toBe(base);
    expect(idempotencyKey(VERSION, "web", "other", "2026-10-25")).not.toBe(base);
    expect(idempotencyKey(VERSION, "web", "all", "2026-10-26")).not.toBe(base);
  });

  test("backoff doubles from 60s and is capped at 6h (same values the SQL test asserts)", () => {
    expect([1, 2, 3, 9, 10, 40].map(backoffSeconds)).toEqual([60, 120, 240, 15360, 21600, 21600]);
    const sql = readFileSync("tests/sql/authority-distribution.sql", "utf8");
    expect(sql).toContain("distribution_backoff_seconds(9) = 15360");
    expect(sql).toContain("distribution_backoff_seconds(10) = 21600");
  });

  test("the plan: items are web only; an edition adds social, telegram, whatsapp, and the digest email only on Monday", () => {
    expect(plannedJobs({ kind: "newsroom_item", date: "2026-10-26" }).map((j) => j.channel)).toEqual(["web"]);
    expect(plannedJobs({ kind: "edition", date: "2026-10-27" }).map((j) => j.channel)).toEqual(["web", "social", "telegram", "whatsapp"]);
    const monday = plannedJobs({ kind: "edition", date: "2026-10-26" });
    expect(monday.map((j) => j.channel)).toContain("email");
    expect(monday.find((j) => j.channel === "email")).toMatchObject({ audienceSegment: "digest_subscribers", scheduleSlot: "2026-10-26" });
    expect(weekStart("2026-10-29")).toBe("2026-10-26");
    expect(weekStart("2026-11-01")).toBe("2026-10-26");
  });
});

test.describe("distribution: enqueue", () => {
  test("a retried compile never queues a second job (idempotent by version, channel, segment, slot)", async () => {
    const { store } = clockStore();
    const first = await enqueueDistribution(store, asset, "2026-10-26", "https://providia.app");
    const second = await enqueueDistribution(store, asset, "2026-10-26", "https://providia.app");
    expect(first.queued.every((q) => q.created)).toBe(true);
    expect(second.queued.every((q) => !q.created)).toBe(true);
    expect(store.jobs.size).toBe(first.queued.length);
    expect(first.queued.map((q) => q.channel)).toEqual(["web", "social", "telegram", "whatsapp", "email"]);
    // another day is another slot
    await enqueueDistribution(store, asset, "2026-10-27", "https://providia.app");
    expect(store.jobs.size).toBe(first.queued.length + 4);
  });

  test("a payload that breaks a channel constraint is rejected at enqueue and never queued", async () => {
    const { store } = clockStore();
    // a stored asset whose highlight smuggles in a link that is not one of the asset's own pages
    const bad: StoredAsset = { ...asset, blocks: [{ id: "b", type: "deadline_table", heading: { text: "h" }, rows: [{ refs: ["r"], cells: { opportunity: "Evil https://phish.example/x" } }] }] };
    const rep = await enqueueDistribution(store, bad, "2026-10-27", "https://providia.app");
    expect(rep.rejected.length).toBeGreaterThanOrEqual(3);
    for (const r of rep.rejected) expect(r.violations.join()).toMatch(/URL that is not in the canonical asset/);
    // nothing rejected reached the queue; only channels that carry no highlight text (web) were queued
    expect([...store.jobs.values()].map((j) => j.input.channel).sort()).toEqual(rep.queued.map((q) => q.channel).sort());
    for (const q of rep.queued) expect(["web"]).toContain(q.channel);
  });
});

test.describe("distribution: worker, retries, dead letter, honesty", () => {
  test("sent is recorded only when the adapter says a provider accepted it; exported is not sent", async () => {
    const { store } = clockStore();
    await enqueueDistribution(store, asset, "2026-10-27", "https://providia.app");
    const adapters: Partial<Record<Channel, ChannelAdapter>> = {
      web: adapter("web", () => ({ kind: "sent", externalId: "/today/x" })),
      social: adapter("social", () => ({ kind: "exported", note: "adapter not connected: needs credentials" })),
      telegram: adapter("telegram", () => ({ kind: "skipped", reason: "nothing to do" })),
      whatsapp: adapter("whatsapp", () => ({ kind: "exported", note: "adapter not connected: needs WhatsApp credentials" })),
    };
    const rep = await runDistribution({ store, adapters, worker: "w1" });
    expect(rep).toMatchObject({ claimed: 4, sent: 1, exported: 2, skipped: 1, retried: 0, deadLettered: 0 });
    const by = (c: Channel) => [...store.jobs.values()].find((j) => j.input.channel === c)!;
    expect(by("web")).toMatchObject({ status: "sent", publicationState: "published", externalId: "/today/x" });
    expect(by("social")).toMatchObject({ status: "exported", publicationState: "exported", externalId: null });
    expect(by("whatsapp").status).toBe("exported");
    expect(by("telegram")).toMatchObject({ status: "skipped", publicationState: "not_applicable" });
    // a second run finds nothing to do
    expect((await runDistribution({ store, adapters, worker: "w1" })).claimed).toBe(0);
  });

  test("a transient failure retries with backoff, then dead-letters at max attempts; every attempt is recorded", async () => {
    const { store, tick } = clockStore();
    await store.enqueue({ contentVersionId: VERSION, channel: "social", audienceSegment: "all", scheduleSlot: "s", payload: payloadFor("social"), maxAttempts: 3 });
    const flaky = adapter("social", () => ({ kind: "retry", error: "timeout" }));
    const job = () => [...store.jobs.values()][0]!;
    let r = await runDistribution({ store, adapters: { social: flaky }, worker: "w" });
    expect(r.retried).toBe(1);
    expect(job()).toMatchObject({ status: "retry_wait", attempts: 1 });
    // not claimable during the backoff
    expect((await runDistribution({ store, adapters: { social: flaky }, worker: "w" })).claimed).toBe(0);
    tick(backoffSeconds(1) * 1000 + 1);
    r = await runDistribution({ store, adapters: { social: flaky }, worker: "w" });
    expect(r.retried).toBe(1);
    expect(job().attempts).toBe(2);
    expect(job().nextAttemptAt! - 1_000_000).toBeGreaterThan(backoffSeconds(1) * 1000); // second wait is longer (120s)
    tick(backoffSeconds(2) * 1000 + 1);
    r = await runDistribution({ store, adapters: { social: flaky }, worker: "w" });
    expect(r.deadLettered).toBe(1);
    expect(job()).toMatchObject({ status: "dead_letter", attempts: 3, lastError: "timeout" });
    expect(job().results.map((x) => x.outcome)).toEqual(["retry", "retry", "failed"]);
    // dead letters are never claimed again
    tick(10 * 24 * 3600 * 1000);
    expect((await runDistribution({ store, adapters: { social: flaky }, worker: "w" })).claimed).toBe(0);
  });

  test("a permanent failure dead-letters on the first attempt", async () => {
    const { store } = clockStore();
    await enqueueDistribution(store, asset, "2026-10-27", "https://providia.app");
    const r = await runDistribution({ store, adapters: { web: adapter("web", () => ({ kind: "failed", error: "not published" })) }, worker: "w" });
    expect(r.deadLettered).toBeGreaterThanOrEqual(1);
    expect([...store.jobs.values()].find((j) => j.input.channel === "web")).toMatchObject({ status: "dead_letter", attempts: 1 });
  });

  test("a missing adapter is a permanent failure; an adapter that throws is a retryable one with a sanitised error", async () => {
    const { store } = clockStore();
    await store.enqueue({ contentVersionId: VERSION, channel: "social", audienceSegment: "all", scheduleSlot: "a", payload: payloadFor("social") });
    await store.enqueue({ contentVersionId: VERSION, channel: "web", audienceSegment: "all", scheduleSlot: "a", payload: payloadFor("web") });
    const thrower: ChannelAdapter = { channel: "web", status: () => ({ connected: true, note: null }), deliver: async () => { throw new Error("boom https://api.telegram.org/bot123456:ABCDEFGHIJKLMNOPQRSTUV/sendMessage failed"); } };
    const r = await runDistribution({ store, adapters: { web: thrower }, worker: "w" });
    const social = [...store.jobs.values()].find((j) => j.input.channel === "social")!;
    const web = [...store.jobs.values()].find((j) => j.input.channel === "web")!;
    expect(social.status).toBe("dead_letter");
    expect(web.status).toBe("retry_wait");
    expect(web.lastError).not.toContain("ABCDEFGHIJKLMNOPQRSTUV");
    expect(web.lastError).not.toContain("api.telegram.org");
    expect(r.jobs.map((j) => j.outcome).sort()).toEqual(["adapter_missing", "adapter_threw"]);
  });

  test("a worker that dies mid-send leaves the job indeterminate and it is NOT retried (no possible double send)", async () => {
    const { store, tick } = clockStore();
    await store.enqueue({ contentVersionId: VERSION, channel: "web", audienceSegment: "all", scheduleSlot: "x", payload: payloadFor("web") });
    const claimed = await store.claim("dead-worker", 1, 30); // claims, then the process dies before completing
    expect(claimed).toHaveLength(1);
    tick(31_000);
    const r = await runDistribution({ store, adapters: { web: adapter("web", () => ({ kind: "sent", externalId: "x" })) }, worker: "healthy" });
    expect(r.claimed).toBe(0);
    expect([...store.jobs.values()][0]!.status).toBe("indeterminate");
    // and the zombie cannot complete it afterwards
    await expect(store.complete({ jobId: claimed[0]!.id, worker: "dead-worker", outcome: "sent" })).rejects.toThrow("distribution:not_claimed");
  });

  test("two workers cannot both own a job; only the owner can complete or fail it", async () => {
    const { store } = clockStore();
    await store.enqueue({ contentVersionId: VERSION, channel: "web", audienceSegment: "all", scheduleSlot: "x", payload: payloadFor("web") });
    const a = await store.claim("a", 5, 60);
    const b = await store.claim("b", 5, 60);
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(0);
    await expect(store.complete({ jobId: a[0]!.id, worker: "b", outcome: "sent" })).rejects.toThrow("not_claimed");
    await expect(store.fail({ jobId: a[0]!.id, worker: "b", error: "x", retryable: true })).rejects.toThrow("not_claimed");
    await store.complete({ jobId: a[0]!.id, worker: "a", outcome: "sent" });
    await expect(store.complete({ jobId: a[0]!.id, worker: "a", outcome: "sent" })).rejects.toThrow("not_claimed");
  });

  test("if recording the outcome fails after a real send, the failure is reported and the job is not re-run", async () => {
    const { store, tick } = clockStore();
    await store.enqueue({ contentVersionId: VERSION, channel: "web", audienceSegment: "all", scheduleSlot: "x", payload: payloadFor("web") });
    let sends = 0;
    const real = store.complete.bind(store);
    store.complete = async () => { throw new Error("db down"); };
    const a = adapter("web", () => { sends++; return { kind: "sent", externalId: "x" }; });
    const r = await runDistribution({ store, adapters: { web: a }, worker: "w", leaseSeconds: 30 });
    expect(r.recordFailed).toBe(1);
    store.complete = real;
    tick(31_000);
    await runDistribution({ store, adapters: { web: a }, worker: "w2" });
    expect(sends).toBe(1);
    expect([...store.jobs.values()][0]!.status).toBe("indeterminate");
  });
});
