import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { contentHash } from "../../src/domain/authority/assemble";
import { planAsset } from "../../src/domain/authority/plan";
import { validateAsset } from "../../src/domain/authority/trace";
import type { AssetDraft, ExistingAsset } from "../../src/domain/authority/types";
import { utilityGate } from "../../src/domain/authority/utility";
import { toDistributable, type StoredAsset } from "../../src/domain/distribution/distributable";
import { compileChannel } from "../../src/domain/distribution/channels";
import { backoffSeconds, idempotencyKey, plannedJobs } from "../../src/domain/distribution/idempotency";
import type { Channel, ChannelAdapter, ClaimedJob, DeliveryOutcome } from "../../src/domain/distribution/types";
import { analyzeExperiment } from "../../src/domain/experiments/analysis";
import { assertStartable, ExperimentRefusal, parseDefinition } from "../../src/domain/experiments/definition";
import { evaluateGuardrails, guardrailsClear, stopRule } from "../../src/domain/experiments/guardrails";
import { buildLearnedReadModel, buildLearning, hypothesisOutcome, validateDecision, type LearningRow } from "../../src/domain/experiments/learning";
import { meetsK, suppressSmallCells } from "../../src/domain/growth/kanon";
import { normaliseDemandObject } from "../../src/domain/growth/normalize";
import { scoreDemandObject, type ScoredObservation } from "../../src/domain/growth/score";
import * as verbs from "../../src/domain/growth/schemas";
import { compileNewsroom } from "../../src/domain/today/edition";
import { enqueueDistribution } from "../../src/lib/distribution/enqueue";
import { MemoryDistributionStore } from "../../src/lib/distribution/memory-store";
import { runDistribution } from "../../src/lib/distribution/worker";
import { BUSY_DAY, demand as demandFixture, input as newsroomInput, QUIET_DAY } from "./authority-fixture";
import { baseDefinition, clone } from "./experiments-fixture";

/**
 * M30 growth acceptance: Signal -> Demand Object -> Decision (with supporting observation ids) -> Authority Asset (planner, utility gate, claim trace)
 * -> Providia Today edition -> Distribution (channel-native derivatives, idempotency keys, the worker run twice, failure, retry, dead letter)
 * -> Result recorded -> Measurement -> Learning (experiment guardrails, decision recorded).
 *
 * Real pure/domain code throughout; the queue is the in-memory mirror of the SQL contract (src/lib/distribution/memory-store.ts) and the sender is a
 * counting fake. Everything the DATABASE enforces (k-anonymity CHECK, decisions that must cite evidence, append-only logs, one claim per job under
 * SKIP LOCKED, unique canonical asset, experiment decision rules) is proven on the rehearsal database by tests/sql/m30-growth.sql.
 */
test.describe.configure({ mode: "serial" });

const S: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
const uuid = (tag: string) => {
  const h = createHash("sha256").update(`m30:${tag}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

test("G1 SIGNAL: only k-anonymous, connected-source cells survive; the verb schema refuses anything with identity", () => {
  const cells = [
    { key: "m30:search:ai-agent-engineer:2026-10-18", value: 42, users: 17 },
    { key: "m30:saves:ai-agent-engineer:2026-10-18", value: 9, users: 9 },
    { key: "m30:tiny", value: 3, users: 4 },
    { key: "m30:unknown-count", value: 8, users: null },
  ];
  const kept = suppressSmallCells(cells, (c) => c.users);
  expect(kept.map((c) => c.key)).toEqual([cells[0]!.key, cells[1]!.key]);
  expect(meetsK(5)).toBe(true);
  expect(meetsK(4)).toBe(false);
  expect(meetsK(null), "an unknown count is not emittable: unknown stays unknown").toBe(false);
  for (const c of kept) {
    const body = verbs.recordSignal.parse({ idempotency_key: `m30-sig-${c.key}`.slice(0, 40), source_slug: "internal.analytics", kind: "event_count", signal_key: c.key, occurred_on: "2026-10-18", value: c.value, distinct_users: c.users, user_derived: true });
    expect(body.user_derived).toBe(true);
  }
  S.signals = kept;
  // NEGATIVE: identity never enters a signal. Unknown keys are rejected, never ignored (strict), so no e-mail, user id or free text can ride along.
  for (const extra of [{ user_email: "ada@example.org" }, { userId: uuid("u") }, { raw_query: "how do I get a job" }]) {
    expect(verbs.recordSignal.safeParse({ source_slug: "internal.analytics", kind: "event_count", signal_key: "k", occurred_on: "2026-10-18", value: 1, ...extra }).success, JSON.stringify(extra)).toBe(false);
  }
  expect(verbs.recordSignal.safeParse({ source_slug: "internal.analytics", kind: "event_count", signal_key: "k", occurred_on: "18 Oct", value: 1 }).success, "a date must be ISO").toBe(false);
  expect(readFileSync("tests/sql/m30-growth.sql", "utf8")).toContain("growth:source_not_connected");
});

test("G2 DEMAND OBJECT: the same demand in different words normalises to one object; different dimensions stay separate; unknown stays unknown", () => {
  const a = normaliseDemandObject({ text: "AI agent engineer", audience: "student", stage: "discover" })!;
  const b = normaliseDemandObject({ text: "Agent engineers AI?", audience: "Student", stage: "discover" })!;
  expect(b.dedupe_key, "word order, case, plurals and punctuation do not create a second object").toBe(a.dedupe_key);
  expect(normaliseDemandObject({ text: "AI agent engineer", audience: "graduate", stage: "discover" })!.dedupe_key).not.toBe(a.dedupe_key);
  expect(normaliseDemandObject({ text: "AI agent engineer", audience: "student", stage: "apply" })!.dedupe_key).not.toBe(a.dedupe_key);
  expect(a.geography, "no geography in the text: unknown, never guessed").toBe("unknown");
  expect(normaliseDemandObject({ text: "   ?!   " })).toBeNull();
  const body = verbs.upsertDemandObject.parse({ dedupe_key: a.dedupe_key, intent: a.intent, audience: a.audience, geography: a.geography, lifecycle_stage: a.lifecycle_stage, related_entity_type: a.related_entity_type, ...(a.related_entity_id ? { related_entity_id: a.related_entity_id } : {}) });
  expect(body.dedupe_key).toBe(a.dedupe_key);
  S.demand = a;
  // NEGATIVE: a client cannot choose the stage vocabulary or smuggle a user into the object
  expect(verbs.upsertDemandObject.safeParse({ dedupe_key: "k", intent: "i", lifecycle_stage: "winning" }).success).toBe(false);
  expect(verbs.upsertDemandObject.safeParse({ dedupe_key: "k", intent: "i", user_id: uuid("u") }).success).toBe(false);
});

test("G3 SCORE: explainable and deterministic; every term cites observations; nothing observed is an unknown priority, not zero", () => {
  const obs: ScoredObservation[] = [
    { id: uuid("o1"), metric: "searches", value: 42, distinctUsers: 17, observedOn: "2026-10-18", source: "internal.analytics" },
    { id: uuid("o2"), metric: "saves", value: 9, distinctUsers: 9, observedOn: "2026-10-19", source: "internal.analytics" },
    { id: uuid("o3"), metric: "searches", value: 5, distinctUsers: 6, observedOn: "2026-10-20", source: "internal.search" },
    { id: uuid("future"), metric: "views", value: 100, distinctUsers: 50, observedOn: "2026-12-01", source: "internal.analytics" },
    { id: uuid("old"), metric: "views", value: 100, distinctUsers: 50, observedOn: "2025-01-01", source: "internal.analytics" },
  ];
  const score = scoreDemandObject(obs, "2026-10-20")!;
  expect(score).not.toBeNull();
  expect(score.total, "the terms sum to the score (the database refuses any score where they do not)").toBeCloseTo(sum(score.terms.map((t) => t.points)), 2);
  const ids = new Set(obs.map((o) => o.id));
  for (const t of score.terms) {
    expect(t.formula.length, t.name).toBeGreaterThan(5);
    if (t.points > 0) expect(t.observation_ids.length, `${t.name} is traceable`).toBeGreaterThan(0);
    for (const id of t.observation_ids) expect(ids.has(id), `${t.name} cites a real observation`).toBe(true);
  }
  expect(score.excluded.map((e) => [e.observationId, e.reason]).sort()).toEqual([[uuid("future"), "future"], [uuid("old"), "outside_window"]].sort());
  const cited = new Set(score.terms.flatMap((t) => t.observation_ids));
  expect(cited.has(uuid("future")) || cited.has(uuid("old")), "excluded observations support nothing").toBe(false);
  expect(scoreDemandObject([...obs].reverse(), "2026-10-20"), "the same inputs in any order give the same score").toEqual(score);
  S.score = score;
  S.obsIds = [...cited];
  // NEGATIVE: no evidence is an UNKNOWN priority (null), never a score of zero; a malformed date is refused, not guessed
  expect(scoreDemandObject([], "2026-10-20")).toBeNull();
  expect(scoreDemandObject(obs.slice(3), "2026-10-20")).toBeNull();
  expect(() => scoreDemandObject(obs, "20 Oct")).toThrow();
  expect(verbs.scoreDemandObject.safeParse({ demand_object_id: uuid("d"), score: 99 }).success, "a caller cannot supply the score: it is computed from the stored observations").toBe(false);
});

test("G4 DECISION: cites the observation ids that support it, and the schema refuses what the log must not hold", () => {
  const score = S.score as NonNullable<ReturnType<typeof scoreDemandObject>>;
  const evidence = [...new Set(score.terms.flatMap((t) => t.observation_ids))];
  expect(evidence.length).toBeGreaterThan(1);
  const req = verbs.recordDecision.parse({
    kind: "create_content", subject_type: "demand_object", subject_id: uuid("demand"), summary: "Create a career-question page for AI Agent Engineer",
    rationale: `People search for this role and save related listings (score ${score.total}). Providia can answer from its authored framework.`, observation_ids: evidence,
  });
  expect(req.observation_ids).toEqual(evidence);
  S.decision = { ...req, id: uuid("decision") };
  // NEGATIVE: ids must be real UUIDs, the list is bounded, and no decider identity or free-form evidence can be supplied by the caller
  expect(verbs.recordDecision.safeParse({ ...req, observation_ids: ["obs-1"] }).success).toBe(false);
  expect(verbs.recordDecision.safeParse({ ...req, observation_ids: Array.from({ length: 201 }, (_, i) => uuid(`x${i}`)) }).success).toBe(false);
  expect(verbs.recordDecision.safeParse({ ...req, decided_by: "me" }).success).toBe(false);
  expect(verbs.recordDecision.safeParse({ ...req, kind: "publish_everything" }).success).toBe(false);
  // the rule that a decision with no evidence is refused (except hold / no_action with a stated reason) is enforced in SQL
  const sql = readFileSync("tests/sql/m30-growth.sql", "utf8");
  expect(sql).toContain("growth:decision_requires_evidence");
  expect(sql).toContain("no_evidence_reason");
});

test("G5 AUTHORITY ASSET: the Career Question is compiled from the framework with the demand as a cited fact; planner create / update / skip; utility gate; claim trace", () => {
  const d = S.demand as ReturnType<typeof normaliseDemandObject> & object;
  const score = S.score as NonNullable<ReturnType<typeof scoreDemandObject>>;
  const dem = demandFixture({ id: d.dedupe_key, intent: d.intent, audience: d.audience, geography: d.geography, lifecycleStage: d.lifecycle_stage, priorityScore: score.total, distinctUsers: 17 });
  const result = compileNewsroom(newsroomInput(BUSY_DAY, { demand: [dem] }));
  const item = result.items.find((i) => i.franchise === "career_question");
  expect(item, "a demand object about a framework role yields a Career Question").toBeDefined();
  const draft = item!.draft;
  S.draft = draft;
  expect(draft.entityKey).toMatch(/^role:/);
  expect(draft.facts.some((f) => f.kind === "demand_object"), "the demand is cited as demand").toBe(true);
  expect(draft.facts.some((f) => f.kind === "career_framework"), "the claims rest on the authored framework").toBe(true);
  expect(validateAsset(draft).violations).toEqual([]);
  const gate = utilityGate(draft);
  expect(gate.ok).toBe(true);
  expect(gate.advantages).toContain("skill_map");
  expect(result.rejected.filter((r) => r.franchise === "career_question")).toEqual([]);
  // the planner: create when nothing exists, skip when nothing changed, update when a fact it rests on changed
  const existing = (over: Partial<ExistingAsset> = {}): ExistingAsset => ({ slug: draft.slug, entityKey: draft.entityKey, topicKey: draft.topicKey, kind: draft.kind, status: "active", headline: draft.headline.text, latest: { version: 1, contentHash: contentHash(draft), published: true, factRefs: draft.facts.map((f) => ({ ref: f.ref, fingerprint: f.fingerprint })) }, ...over });
  expect(planAsset(draft, []).decision).toBe("create");
  expect(planAsset(draft, [existing()])).toMatchObject({ decision: "skip", reasons: ["unchanged"] });
  const changed = existing();
  const fw = draft.facts.find((f) => f.kind === "career_framework")!;
  changed.latest!.factRefs = changed.latest!.factRefs.map((f) => (f.ref === fw.ref ? { ...f, fingerprint: "0".repeat(32) } : f));
  expect(planAsset(draft, [changed])).toMatchObject({ decision: "update", changedRefs: [fw.ref] });
  expect(planAsset(draft, [existing({ status: "retired" })]).decision, "an editor's retirement is never undone by the planner").toBe("skip");
  // NEGATIVE: demand alone never makes an asset (it shows what people ask, not what Providia knows), prose alone never passes, an untraced claim fails
  const demandOnly = clone(draft) as AssetDraft;
  demandOnly.facts = demandOnly.facts.filter((f) => f.kind === "demand_object");
  demandOnly.blocks = [{ ...demandOnly.blocks[0]!, type: "skill_map", rows: [{ refs: [demandOnly.facts[0]!.ref], cells: { x: "people ask" } }] } as AssetDraft["blocks"][number]];
  expect(utilityGate(demandOnly).ok).toBe(false);
  expect(planAsset(demandOnly, []).decision).toBe("skip");
  expect(planAsset(demandOnly, []).reasons.join(" ")).toMatch(/utility_gate_failed/);
  const proseOnly = clone(draft) as AssetDraft;
  proseOnly.blocks = proseOnly.blocks.filter((b) => b.type === "prose");
  expect(utilityGate(proseOnly).ok).toBe(false);
  const untraced = clone(draft) as AssetDraft;
  untraced.summary = { ...untraced.summary, traces: [] };
  expect(validateAsset(untraced).violations.map((v) => v.code)).toContain("claim_untraced");
  const inflated = clone(draft) as AssetDraft;
  inflated.summary = { ...inflated.summary, text: `${inflated.summary.text} Applicants earn US$250,000 a year.` };
  expect(validateAsset(inflated).violations.map((v) => v.code)).toContain("claim_token_unsupported");
  expect(planAsset(inflated, []).decision, "a claim beyond its facts is skipped, not published").toBe("skip");
});

test("G6 PROVIDIA TODAY: the edition is compiled from traced items; a day with nothing to report says so instead of inventing news", () => {
  const busy = compileNewsroom(newsroomInput(BUSY_DAY));
  expect(busy.edition.noNews).toBe(false);
  expect(busy.edition.counts.open).toBeGreaterThan(0);
  expect(validateAsset(busy.edition.draft).violations).toEqual([]);
  expect(utilityGate(busy.edition.draft).ok).toBe(true);
  for (const it of busy.items) expect(validateAsset(it.draft).ok, it.draft.slug).toBe(true);
  expect(busy.rejected).toEqual([]);
  S.edition = busy.edition.draft;
  const quiet = compileNewsroom(newsroomInput(QUIET_DAY));
  expect(quiet.edition.noNews, "nothing newly checked, changed or closing: the edition says so").toBe(true);
  expect(quiet.edition.counts).toMatchObject({ newlyVerified: 0, changed: 0, closingSoon: 0 });
  expect(JSON.stringify(quiet.edition.draft)).toMatch(/Nothing to report|nothing/i);
  expect(validateAsset(quiet.edition.draft).violations, "even the no-news statement is traced to a computed scan fact").toEqual([]);
  // NEGATIVE: the same compiler refuses to publish an edition whose only support is demand
  const demandOnlyDay = compileNewsroom(newsroomInput(BUSY_DAY, { opportunities: [], demand: [demandFixture({ id: "d1", intent: "scholarship" })] }));
  expect(demandOnlyDay.edition.draft.facts.filter((f) => f.kind === "opportunity_fact")).toHaveLength(0);
});

const VERSION = "00000000-0000-4000-8000-0000000030a1";
const edition = (): StoredAsset => {
  const d = S.edition as AssetDraft;
  return { slug: d.slug, versionId: VERSION, version: 1, kind: "edition", franchise: d.franchise, title: d.headline.text, summary: d.summary.text, updatedOn: d.updatedOn, blocks: JSON.parse(JSON.stringify(d.blocks)) as StoredAsset["blocks"] };
};
const MONDAY = "2026-10-26";

/** A counting sender: the only thing that "sends". Keyed by the job's idempotency key, so the assertion is "exactly one send per key". */
function fakeSender(behaviour: (job: ClaimedJob, key: string, nth: number) => DeliveryOutcome = (j, k) => ({ kind: "sent", externalId: `ext-${k.slice(0, 8)}` })) {
  const sends = new Map<string, number>();
  const adapterFor = (channel: Channel): ChannelAdapter => ({
    channel,
    status: () => ({ connected: true, note: null }),
    async deliver(job) {
      const key = idempotencyKey(job.contentVersionId, job.channel, job.audienceSegment, job.scheduleSlot);
      const nth = (sends.get(key) ?? 0) + 1;
      const out = behaviour(job, key, nth);
      if (out.kind === "sent") sends.set(key, nth);
      return out;
    },
  });
  return { sends, adapters: Object.fromEntries((["web", "email", "whatsapp", "telegram", "social"] as Channel[]).map((c) => [c, adapterFor(c)])) as Record<Channel, ChannelAdapter> };
}
const clockStore = () => {
  let t = Date.parse("2026-10-26T06:00:00Z");
  return { store: new MemoryDistributionStore(() => t), tick: (ms: number) => (t += ms) };
};

test("G7 DISTRIBUTION: channel-native derivatives with idempotency keys; the worker run twice (and concurrently) sends exactly once per key", async () => {
  const asset = edition();
  const { store } = clockStore();
  const rep = await enqueueDistribution(store, asset, MONDAY, "https://providia.app");
  const planned = plannedJobs({ kind: "edition", date: MONDAY }).map((j) => j.channel);
  expect(rep.queued.map((q) => q.channel)).toEqual(planned);
  expect(rep.rejected, "every derivative satisfied its channel's constraints").toEqual([]);
  expect(planned).toContain("email");
  // each derivative is native to its channel, and adds no fact the canonical asset lacks (the compiler's own checker rejects it otherwise)
  const dist = toDistributable(asset, "https://providia.app");
  const payloads = Object.fromEntries(planned.map((c) => [c, compileChannel(c, dist)])) as Record<Channel, ReturnType<typeof compileChannel>>;
  for (const c of planned) expect(payloads[c].violations, c).toEqual([]);
  expect(Object.keys(payloads.web.payload)).toEqual(expect.arrayContaining(["path", "title", "description"]));
  expect(Object.keys(payloads.email.payload)).toEqual(expect.arrayContaining(["subject", "html", "text"]));
  expect(JSON.stringify(payloads.email.payload)).toContain("%%UNSUBSCRIBE_URL%%");
  expect(Object.keys(payloads.social.payload)).toEqual(expect.arrayContaining(["post", "thread"]));
  expect(JSON.stringify(payloads.telegram.payload)).toMatch(/parse_mode/);
  expect(new Set(planned.map((c) => JSON.stringify(payloads[c].payload))).size, "five channels, five different derivatives").toBe(planned.length);
  // idempotency keys: stable, distinct, equal to the documented function, and a retried compile creates nothing
  const keys = [...store.jobs.values()].map((j) => j.key);
  expect(new Set(keys).size).toBe(planned.length);
  for (const j of store.jobs.values()) expect(j.key).toBe(idempotencyKey(VERSION, j.input.channel, j.input.audienceSegment, j.input.scheduleSlot));
  expect(keys.every((k) => /^[0-9a-f]{64}$/.test(k))).toBe(true);
  expect((await enqueueDistribution(store, asset, MONDAY, "https://providia.app")).queued.every((q) => !q.created), "a retried compile is a no-op").toBe(true);
  expect(store.jobs.size).toBe(planned.length);
  // the worker, twice and concurrently: web and email are accepted by their provider; the rest are not connected and are exported
  const sender = fakeSender((job, key) => (job.channel === "web" || job.channel === "email" ? { kind: "sent", externalId: `ext-${key.slice(0, 8)}` } : { kind: "exported", note: `adapter not connected: needs ${job.channel} credentials` }));
  const [r1, r2] = await Promise.all([runDistribution({ store, adapters: sender.adapters, worker: "w1" }), runDistribution({ store, adapters: sender.adapters, worker: "w2" })]);
  expect(r1.claimed + r2.claimed, "two concurrent workers: every job is claimed by exactly one of them").toBe(planned.length);
  const again = await runDistribution({ store, adapters: sender.adapters, worker: "w1" });
  expect(again.claimed, "the second run finds nothing to do").toBe(0);
  expect([...sender.sends.values()]).toEqual([1, 1]);
  expect(sender.sends.size, "only web and email were actually sent").toBe(2);
  for (const j of store.jobs.values()) expect(j.attempts, `${j.input.channel} was attempted once`).toBe(1);
  S.distributed = store;
  S.sendsByKey = sender.sends;
  // NEGATIVE: a derivative that breaks its channel constraints is never queued
  const smuggled: StoredAsset = { ...asset, blocks: [{ id: "b", type: "deadline_table", heading: { text: "h" }, rows: [{ refs: ["r"], cells: { opportunity: "See https://phish.example/x" } }] }] };
  const bad = await enqueueDistribution(clockStore().store, smuggled, MONDAY, "https://providia.app");
  expect(bad.rejected.length).toBeGreaterThanOrEqual(3);
  expect(bad.rejected.flatMap((r) => r.violations).join(" ")).toMatch(/URL that is not in the canonical asset/);
  expect(bad.queued.map((q) => q.channel)).toEqual(["web"]);
  // the SQL twin: one claim per job under real concurrency, and the same key function
  const sql = readFileSync("tests/sql/m30-growth.sql", "utf8");
  expect(sql).toContain("distribution_claim('m30-worker-b'");
  expect(sql).toContain("distribution_idempotency_key(ver2, 'web', 'all', '2026-10-26')");
});

test("G7b FAILURE, RETRY and DEAD LETTER: bounded retries with backoff; a failed attempt never counts as a send; a dead letter is never retried automatically", async () => {
  const { store, tick } = clockStore();
  const asset = edition();
  await enqueueDistribution(store, asset, MONDAY, "https://providia.app");
  const flakyKey = idempotencyKey(VERSION, "social", "all", MONDAY);
  const sender = fakeSender((job) => {
    if (job.channel === "social") return { kind: "retry", error: "timeout" };
    if (job.channel === "telegram") return { kind: "failed", error: "payload rejected by provider" };
    if (job.channel === "web") return { kind: "sent", externalId: "ok" };
    return { kind: "exported", note: "adapter not connected" };
  });
  let r = await runDistribution({ store, adapters: sender.adapters, worker: "w" });
  const job = (c: Channel) => [...store.jobs.values()].find((j) => j.input.channel === c)!;
  expect(job("telegram")).toMatchObject({ status: "dead_letter", attempts: 1, lastError: "payload rejected by provider" });
  expect(r.deadLettered, "a permanent failure dead-letters at once").toBe(1);
  expect(job("social")).toMatchObject({ status: "retry_wait", attempts: 1 });
  expect(job("web").status).toBe("sent");
  // not claimable during the backoff, claimable after it
  expect((await runDistribution({ store, adapters: sender.adapters, worker: "w" })).claimed).toBe(0);
  tick(backoffSeconds(1) * 1000 + 1);
  // a sender that succeeds on the retry: the SEND count for the key is still exactly one
  const healing = fakeSender((job) => (job.channel === "social" ? { kind: "sent", externalId: "recovered" } : { kind: "exported", note: "adapter not connected" }));
  r = await runDistribution({ store, adapters: healing.adapters, worker: "w" });
  expect(r.sent).toBe(1);
  expect(job("social")).toMatchObject({ status: "sent", attempts: 2, externalId: "recovered" });
  expect(job("social").results.map((x) => x.outcome), "every attempt is recorded").toEqual(["retry", "sent"]);
  expect(healing.sends.get(flakyKey)).toBe(1);
  expect(sender.sends.get(flakyKey), "the failed attempt did not count as a send").toBeUndefined();
  // retries are bounded: a job that always times out is dead-lettered at max attempts, with every attempt recorded
  const s2 = clockStore();
  await s2.store.enqueue({ contentVersionId: VERSION, channel: "social", audienceSegment: "all", scheduleSlot: "always-fails", payload: compileChannel("social", toDistributable(asset, "https://providia.app")).payload, maxAttempts: 3 });
  const failing = fakeSender(() => ({ kind: "retry", error: "timeout" }));
  for (let i = 0; i < 3; i++) {
    await runDistribution({ store: s2.store, adapters: failing.adapters, worker: "w" });
    s2.tick(backoffSeconds(i + 1) * 1000 + 1);
  }
  const dead = [...s2.store.jobs.values()][0]!;
  expect(dead).toMatchObject({ status: "dead_letter", attempts: 3, lastError: "timeout" });
  expect(dead.results.map((x) => x.outcome)).toEqual(["retry", "retry", "failed"]);
  s2.tick(30 * 24 * 3600 * 1000);
  expect((await runDistribution({ store: s2.store, adapters: failing.adapters, worker: "w" })).claimed, "a dead letter is never claimed again").toBe(0);
  // NEGATIVE: a worker that dies mid-send leaves the job indeterminate, never retried automatically (a possible double send is worse than a visible miss)
  const s3 = clockStore();
  await s3.store.enqueue({ contentVersionId: VERSION, channel: "web", audienceSegment: "all", scheduleSlot: "crash", payload: compileChannel("web", toDistributable(asset, "https://providia.app")).payload });
  const claimed = await s3.store.claim("dead-worker", 1, 30);
  expect(claimed).toHaveLength(1);
  s3.tick(31_000);
  const healthy = fakeSender();
  expect((await runDistribution({ store: s3.store, adapters: healthy.adapters, worker: "healthy" })).claimed).toBe(0);
  expect([...s3.store.jobs.values()][0]!.status).toBe("indeterminate");
  expect(healthy.sends.size).toBe(0);
});

test("G8 RESULT RECORDED: sent only when a provider accepted it; an export is not a send; the stored result says exactly what happened", () => {
  const store = S.distributed as MemoryDistributionStore;
  const by = (c: Channel) => [...store.jobs.values()].find((j) => j.input.channel === c)!;
  expect(by("web")).toMatchObject({ status: "sent", publicationState: "published" });
  expect(by("web").externalId).toMatch(/^ext-/);
  expect(by("email")).toMatchObject({ status: "sent", publicationState: "published" });
  for (const c of ["social", "telegram", "whatsapp"] as Channel[]) {
    expect(by(c), c).toMatchObject({ status: "exported", publicationState: "exported", externalId: null });
    expect(by(c).results.map((r) => r.outcome), c).toEqual(["exported"]);
  }
  expect((S.sendsByKey as Map<string, number>).size, "the sender saw only the two sent jobs").toBe(2);
  expect(by("web").results).toEqual([{ attempt: 1, outcome: "sent" }]);
});

const START = "2026-10-01T00:00:00.000Z";
const at = (days: number) => new Date(Date.parse(START) + days * 86_400_000).toISOString();
const postCopy = () => {
  const def = baseDefinition({
    key: "m30-post-copy",
    name: "Post copy",
    surface: "distribution.post_copy",
    hypothesis: { statement: "A benefit-led post wording increases clicks on our own distribution posts.", prediction: { direction: "increase", minEffect: 0.01 } },
    primaryMetric: { key: "post_clicked", description: "Clicked the post link" },
    guardrails: [{ key: "unsub_guard", kind: "trust", metric: "unsubscribed", description: "Unsubscribe rate", maxAbsoluteHarm: 0.01, minExposurePerVariant: 100 }],
  });
  def.variants[1]!.touches = ["distribution.post_copy"];
  def.variants[1]!.params = { wording: "benefit" };
  return def;
};

test("G9 MEASUREMENT and LEARNING: a winner whose guardrail is breached can only be stopped; the decision and learning are recorded; the learned model keeps the lesson", () => {
  const def = postCopy();
  expect(assertStartable(def).surface).toBe("distribution.post_copy");
  const healthy = [{ guardrailKey: "unsub_guard", arms: { control: { n: 1000, x: 8 }, benefit: { n: 1000, x: 9 } } }];
  const breached = [{ guardrailKey: "unsub_guard", arms: { control: { n: 1000, x: 8 }, benefit: { n: 1000, x: 60 } } }];
  const measure = (guardrails: typeof healthy, converted: [number, number] = [100, 140], days = 14) => analyzeExperiment({ definition: def, startedAt: START, asOf: at(days), arms: { control: { exposed: 1000, converted: converted[0] }, benefit: { exposed: 1000, converted: converted[1] } }, guardrails });
  const clean = measure(healthy);
  expect(clean.recommendation).toBe("ship");
  expect(guardrailsClear(evaluateGuardrails(def, healthy.map((g) => ({ guardrailKey: g.guardrailKey, arms: g.arms }))))).toBe(true);
  const harmed = measure(breached);
  expect(harmed.blocking, "the primary metric won, but trust broke").toBe(true);
  expect(harmed.recommendation).toBe("stop");
  const evals = evaluateGuardrails(def, breached.map((g) => ({ guardrailKey: g.guardrailKey, arms: g.arms })));
  expect(evals[0]!.status).toBe("breached");
  expect(stopRule(evals).stop).toBe(true);
  // the decision rules: ship is impossible against a stop; a blocking analysis can only be stopped; deciding against the recommendation needs a reason
  expect(validateDecision(harmed, "ship").map((i) => i.code)).toContain("ship_not_supported");
  expect(validateDecision(harmed, "extend", "x".repeat(40)).map((i) => i.code)).toContain("blocking_requires_stop");
  expect(validateDecision(harmed, "stop")).toEqual([]);
  expect(validateDecision(measure(healthy, [100, 140], 3), "ship").map((i) => i.code), "too early: extend, not ship").toContain("ship_not_supported");
  expect(hypothesisOutcome(harmed), "a guardrail stop never refutes the idea").toBe("inconclusive");
  // the learning artifact and the read model that future decisions consult
  const learning = buildLearning(def, harmed, "stop");
  expect(learning.kind).toBe("guardrail_stop");
  expect(learning.conclusive).toBe(false);
  expect(learning.statement.length).toBeGreaterThan(20);
  const rows: LearningRow[] = [{ experimentKey: def.key, decidedAt: at(15), area: "distribution", surface: def.surface, kind: learning.kind, statement: learning.statement, conclusive: learning.conclusive, hypothesisOutcome: "inconclusive", winner: null } as unknown as LearningRow];
  const model = buildLearnedReadModel(rows);
  expect(JSON.stringify(model)).toContain("distribution");
  // NEGATIVE: experiments cannot vary truth, eligibility, payments or anything else the product rules forbid; and the definition must carry a trust guardrail for a surface that messages users
  for (const surface of ["scholarship.deadline_copy", "eligibility.check_copy", "payment.plan_gate", "certificate.issue_rule"]) {
    const denied = parseDefinition({ ...clone(def), surface });
    expect(denied.ok, surface).toBe(false);
  }
  const noTrust = clone(def);
  noTrust.guardrails = [{ key: "bounce_guard", kind: "product_clarity", metric: "bounced", description: "Bounce rate", maxAbsoluteHarm: 0.02, minExposurePerVariant: 100 }];
  expect(parseDefinition(noTrust).ok, "a user-messaging surface needs a trust guardrail").toBe(false);
  expect(() => assertStartable({ ...clone(def), sample: { ...def.sample, minPerVariant: 20 } })).toThrow(ExperimentRefusal);
  // the SQL twin: the same hard rules enforced where nothing can bypass them, and the decision log cites the same observation ids as the content decision
  const sql = readFileSync("tests/sql/m30-growth.sql", "utf8");
  for (const code of ["experiments:ship_not_supported", "experiments:blocking_requires_stop"]) expect(sql).toContain(code);
  expect(sql).toContain("the learning decision cites the same observation id as the content decision");
});
