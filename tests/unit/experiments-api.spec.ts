import { expect, test } from "@playwright/test";
import type { ExperimentsRpc } from "../../src/lib/experiments/db";
import { guardRpc } from "../../src/lib/growth/db";
import { OPERATOR_RPC, PUBLIC_RPC, CRON_RPC } from "../../src/lib/experiments/db";
import { VERBS, handleExperimentsRequest, statusFor } from "../../src/lib/experiments/handler";
import { handlePublicEvent } from "../../src/lib/experiments/public";
import { evaluateExperiment, recordExperimentDecision, sweepRunning, DecisionRefusal, startExperiment } from "../../src/lib/experiments/service";
import { resetConfigCache, logMetricForUser } from "../../src/lib/experiments/assign";
import { hashSubject, ANON_COOKIE } from "../../src/lib/experiments/subject";
import { assign } from "../../src/domain/experiments/assignment";
import { baseDefinition, clone } from "./experiments-fixture";

const TOKEN = "t".repeat(40);
const ID = "11111111-1111-4111-8111-111111111111";
const AN = "22222222-2222-4222-8222-222222222222";

type Handler = (args: Record<string, unknown>) => unknown;
function fakeRpc(handlers: Record<string, Handler>) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc: ExperimentsRpc = async (fn, args) => {
    calls.push({ fn, args });
    const h = handlers[fn];
    if (!h) return { data: fn === "experiments_api_rate_count" ? { count: 0 } : {}, error: null };
    try {
      return { data: h(args), error: null };
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : String(e), code: (e as { code?: string }).code } };
    }
  };
  return { rpc, calls, count: (fn: string) => calls.filter((c) => c.fn === fn).length };
}

const req = (verb: string, body?: unknown, init: { method?: string; headers?: Record<string, string> } = {}) =>
  new Request(`http://localhost/api/experiments/${verb}`, {
    method: init.method ?? "POST",
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json", ...(init.headers ?? {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

test.describe("experiments: operator API", () => {
  test("a missing, short or wrong token is a 404 that looks like an unknown route, and touches nothing", async () => {
    const f = fakeRpc({});
    for (const auth of [undefined, "Bearer wrong-wrong-wrong-wrong-wrong-wrong-xx", `Bearer ${"t".repeat(10)}`, "Basic abc"]) {
      const r = await handleExperimentsRequest(new Request("http://x/api/experiments/list_experiments", { method: "POST", headers: auth ? { authorization: auth } : {} }), "list_experiments", { rpc: f.rpc, token: TOKEN });
      expect(r.status).toBe(404);
    }
    expect((await handleExperimentsRequest(req("list_experiments", {}), "list_experiments", { rpc: f.rpc, token: undefined })).status).toBe(404);
    expect((await handleExperimentsRequest(req("list_experiments", {}), "list_experiments", { rpc: f.rpc, token: "short" })).status).toBe(404);
    expect((await handleExperimentsRequest(req("nope", {}), "nope", { rpc: f.rpc, token: TOKEN })).status).toBe(404);
    expect((await handleExperimentsRequest(req("constructor", {}), "constructor", { rpc: f.rpc, token: TOKEN })).status).toBe(404);
    expect(f.calls).toHaveLength(0);
  });

  test("writes are POST only; reads accept GET", async () => {
    const f = fakeRpc({ experiments_api_list: () => ({ experiments: [] }) });
    const w = await handleExperimentsRequest(req("start_experiment", undefined, { method: "GET" }), "start_experiment", { rpc: f.rpc, token: TOKEN });
    expect(w.status).toBe(405);
    const r = await handleExperimentsRequest(req("list_experiments", undefined, { method: "GET" }), "list_experiments", { rpc: f.rpc, token: TOKEN });
    expect(r.status).toBe(200);
  });

  test("bodies are strict: unknown keys and bad values are 400 with paths only, never the submitted values", async () => {
    const f = fakeRpc({});
    const secret = "SECRET-VALUE-123";
    const r = await handleExperimentsRequest(req("start_experiment", { experiment_id: secret, extra: secret }, { headers: { "idempotency-key": "key-0000001" } }), "start_experiment", { rpc: f.rpc, token: TOKEN });
    expect(r.status).toBe(400);
    const text = await r.text();
    expect(text).toContain("validation");
    expect(text).not.toContain(secret);
    expect(f.count("experiments_api_start")).toBe(0);
    // the rejection itself is audited, without the body
    const audit = f.calls.find((c) => c.fn === "experiments_api_audit")!;
    expect(JSON.stringify(audit.args)).not.toContain(secret);
    expect((audit.args.p as { outcome: string }).outcome).toBe("rejected");
  });

  test("a write without an Idempotency-Key is refused before any SQL runs", async () => {
    const f = fakeRpc({});
    const r = await handleExperimentsRequest(req("stop_experiment", { experiment_id: ID, reason: "paused by the operator" }), "stop_experiment", { rpc: f.rpc, token: TOKEN });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("idempotency_key_required");
    expect(f.count("experiments_api_stop")).toBe(0);
    const ok = await handleExperimentsRequest(req("stop_experiment", { experiment_id: ID, reason: "paused by the operator" }, { headers: { "idempotency-key": "abcdefgh-1" } }), "stop_experiment", { rpc: f.rpc, token: TOKEN });
    expect(ok.status).toBe(200);
    expect(f.calls.find((c) => c.fn === "experiments_api_stop")!.args).toMatchObject({ p_key: "abcdefgh-1", p: { experiment_id: ID, kind: "manual" } });
  });

  test("define_experiment refuses an incomplete definition with 422 and issue codes, and writes nothing", async () => {
    const f = fakeRpc({ experiments_api_define: () => ({ experimentId: ID, status: "planned", startable: true }) });
    const bad = clone(baseDefinition());
    bad.guardrails = [];
    bad.sample.minDurationDays = 2;
    bad.hypothesis.statement = "short";
    const r = await handleExperimentsRequest(req("define_experiment", { definition: bad }, { headers: { "idempotency-key": "def-key-0001" } }), "define_experiment", { rpc: f.rpc, token: TOKEN });
    expect(r.status).toBe(422);
    const j = await r.json();
    expect(j.error).toBe("refused");
    expect([...new Set(j.issues.map((i: { code: string }) => i.code))].sort()).toEqual(["duration_too_short", "missing_guardrail", "missing_hypothesis"]);
    expect(f.count("experiments_api_define")).toBe(0);
    const audit = f.calls.find((c) => c.fn === "experiments_api_audit")!;
    expect((audit.args.p as { http_status: number }).http_status).toBe(422);
  });

  test("define_experiment refuses a denied surface", async () => {
    const f = fakeRpc({});
    const bad = baseDefinition({ surface: "eligibility.result_copy" });
    const r = await handleExperimentsRequest(req("define_experiment", { definition: bad }, { headers: { "idempotency-key": "def-key-0002" } }), "define_experiment", { rpc: f.rpc, token: TOKEN });
    expect(r.status).toBe(422);
    expect((await r.json()).issues.map((i: { code: string }) => i.code)).toContain("denied_surface");
    expect(f.count("experiments_api_define")).toBe(0);
  });

  test("define_experiment sends the validated definition (with a generated salt when none was given) to SQL", async () => {
    const f = fakeRpc({ experiments_api_define: () => ({ experimentId: ID, status: "planned", startable: true }) });
    const def = clone(baseDefinition()) as unknown as Record<string, unknown>;
    delete def.salt;
    const r = await handleExperimentsRequest(req("define_experiment", { definition: def }, { headers: { "idempotency-key": "def-key-0003" } }), "define_experiment", { rpc: f.rpc, token: TOKEN });
    expect(r.status).toBe(200);
    const sent = f.calls.find((c) => c.fn === "experiments_api_define")!.args as { p_key: string; p: { definition: { salt: string; key: string } } };
    expect(sent.p_key).toBe("def-key-0003");
    expect(sent.p.definition.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(sent.p.definition.key).toBe("exp-cta-label");
  });

  test("a replayed write is audited as 'replayed'; every call writes exactly one audit row holding a hash, not the body", async () => {
    const f = fakeRpc({ experiments_api_stop: () => ({ experimentId: ID, status: "stopped", stopKind: "manual", replayed: true }) });
    await handleExperimentsRequest(req("stop_experiment", { experiment_id: ID, reason: "paused by the operator" }, { headers: { "idempotency-key": "abcdefgh-2" } }), "stop_experiment", { rpc: f.rpc, token: TOKEN });
    const audits = f.calls.filter((c) => c.fn === "experiments_api_audit");
    expect(audits).toHaveLength(1);
    const p = audits[0]!.args.p as { outcome: string; request_hash: string; detail: Record<string, unknown> };
    expect(p.outcome).toBe("replayed");
    expect(p.request_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(p)).not.toContain("paused by the operator");
  });

  test("SQL errors map to the right status and never leak a message; unknown errors are a generic 500", async () => {
    const run = async (message: string) => {
      const f = fakeRpc({ experiments_api_start: () => { throw new Error(message); }, experiments_api_get: () => ({ definition: baseDefinition() }) });
      const r = await handleExperimentsRequest(req("start_experiment", { experiment_id: ID }, { headers: { "idempotency-key": "abcdefgh-3" } }), "start_experiment", { rpc: f.rpc, token: TOKEN });
      return { status: r.status, body: await r.json() };
    };
    expect((await run("experiments:not_found")).status).toBe(404);
    expect((await run("experiments:bad_transition")).status).toBe(409);
    expect((await run("experiments:layer_overlap")).status).toBe(409);
    expect((await run("experiments:frozen")).status).toBe(409);
    expect((await run("experiments:idempotency_key_reused")).status).toBe(409);
    const pre = await run("experiments:prereg_incomplete:missing_guardrail,sample_too_small");
    expect(pre.status).toBe(422);
    expect(pre.body.codes).toEqual(["missing_guardrail", "sample_too_small"]);
    expect((await run("experiments:not_preregistered")).status).toBe(422);
    const boom = await run("connection to 10.0.0.5 refused: password=hunter2");
    expect(boom.status).toBe(500);
    expect(JSON.stringify(boom.body)).not.toContain("hunter2");
    expect(boom.body.error).toBe("internal_error");
    expect(statusFor("missing_reason")).toBe(400);
    expect(statusFor("something_else")).toBe(422);
  });

  test("rate limit counts the audit table and answers 429 with Retry-After; an unavailable DB is 503", async () => {
    const f = fakeRpc({ experiments_api_rate_count: () => ({ count: 120 }) });
    const r = await handleExperimentsRequest(req("list_experiments", {}), "list_experiments", { rpc: f.rpc, token: TOKEN });
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("30");
    const down = fakeRpc({ experiments_api_rate_count: () => { throw new Error("db down"); } });
    expect((await handleExperimentsRequest(req("list_experiments", {}), "list_experiments", { rpc: down.rpc, token: TOKEN })).status).toBe(503);
  });

  test("oversized and malformed bodies are refused", async () => {
    const f = fakeRpc({});
    const big = await handleExperimentsRequest(new Request("http://x/", { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "idempotency-key": "abcdefgh-4" }, body: "x".repeat(300_000) }), "stop_experiment", { rpc: f.rpc, token: TOKEN });
    expect(big.status).toBe(413);
    const bad = await handleExperimentsRequest(new Request("http://x/", { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "idempotency-key": "abcdefgh-5" }, body: "{not json" }), "stop_experiment", { rpc: f.rpc, token: TOKEN });
    expect(bad.status).toBe(400);
    const arr = await handleExperimentsRequest(req("stop_experiment", [1, 2], { headers: { "idempotency-key": "abcdefgh-6" } }), "stop_experiment", { rpc: f.rpc, token: TOKEN });
    expect(arr.status).toBe(400);
  });

  test("the verb vocabulary contains nothing outside experiments", () => {
    expect(Object.keys(VERBS).sort()).toEqual(["define_experiment", "evaluate_experiment", "get_experiment", "learned", "list_experiments", "record_decision", "start_experiment", "stop_experiment"]);
    for (const v of Object.keys(VERBS)) expect(v).not.toMatch(/pay|auth|plan|eligib|evidence|certificate|verify|subscription|entitle/);
  });
});

const goodCounts = (over: Record<string, { exposed: number; metrics: Record<string, number> }> = {}) => ({
  definitionHash: "h".repeat(64),
  variants: {
    control: { exposed: 1000, metrics: { signup_started: 100, bounced: 200 } },
    benefit: { exposed: 1000, metrics: { signup_started: 140, bounced: 205 } },
    ...over,
  },
});
const getResult = (extra: Record<string, unknown> = {}) => ({
  id: ID,
  key: "exp-cta-label",
  status: "running",
  startedAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
  definition: baseDefinition(),
  definitionHash: "h".repeat(64),
  previousInformationFraction: 0,
  latestAnalysis: null,
  ...extra,
});

test.describe("experiments: service (evaluate, auto-stop, decide, start)", () => {
  test("evaluate analyses live counts, stores a snapshot, and does not stop a healthy experiment", async () => {
    const f = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_counts: () => goodCounts(), experiments_api_save_analysis: () => ({ analysisId: AN, stopped: false }) });
    const out = await evaluateExperiment(f.rpc, ID);
    expect(out.analysis.recommendation).toBe("ship");
    expect(out.saved).toBe(true);
    expect(out.stopped).toBe(false);
    const sent = f.calls.find((c) => c.fn === "experiments_api_save_analysis")!.args as { p_key: string; p: Record<string, unknown> };
    expect(sent.p.recommendation).toBe("ship");
    expect(sent.p.winner).toBe("benefit");
    expect(sent.p.stop).toBeUndefined();
    expect(sent.p.definition_hash).toBe("h".repeat(64));
    expect(sent.p_key.length).toBeGreaterThanOrEqual(8);
    expect(sent.p_key.length).toBeLessThanOrEqual(128);
  });

  test("automatic stop: a breached guardrail stops a running experiment through the snapshot", async () => {
    const counts = goodCounts({ benefit: { exposed: 1000, metrics: { signup_started: 140, bounced: 260 } } });
    const f = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_counts: () => counts, experiments_api_save_analysis: () => ({ analysisId: AN, stopped: true }) });
    const out = await evaluateExperiment(f.rpc, ID);
    expect(out.analysis.recommendation).toBe("stop");
    expect(out.analysis.blocking).toBe(true);
    expect(out.stopped).toBe(true);
    const sent = f.calls.find((c) => c.fn === "experiments_api_save_analysis")!.args as { p: { stop?: { kind: string }; blocking: boolean; recommendation: string } };
    expect(sent.p.stop).toEqual({ kind: "guardrail" });
    expect(sent.p.recommendation).toBe("stop");
  });

  test("a sample ratio mismatch stops it with kind 'srm'; corrupt counts with 'data_integrity'", async () => {
    const srm = goodCounts({ benefit: { exposed: 1300, metrics: { signup_started: 400, bounced: 200 } } });
    const f1 = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_counts: () => srm, experiments_api_save_analysis: () => ({ analysisId: AN, stopped: true }) });
    await evaluateExperiment(f1.rpc, ID);
    expect((f1.calls.find((c) => c.fn === "experiments_api_save_analysis")!.args as { p: { stop: { kind: string } } }).p.stop.kind).toBe("srm");
    const bad = goodCounts({ benefit: { exposed: 100, metrics: { signup_started: 500, bounced: 1 } } });
    const f2 = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_counts: () => bad, experiments_api_save_analysis: () => ({ analysisId: AN, stopped: true }) });
    await evaluateExperiment(f2.rpc, ID);
    expect((f2.calls.find((c) => c.fn === "experiments_api_save_analysis")!.args as { p: { stop: { kind: string } } }).p.stop.kind).toBe("data_integrity");
  });

  test("auto_stop=false analyses but never asks SQL to stop; an already stopped experiment is not stopped again", async () => {
    const counts = goodCounts({ benefit: { exposed: 1000, metrics: { signup_started: 140, bounced: 260 } } });
    const f = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_counts: () => counts, experiments_api_save_analysis: () => ({ analysisId: AN, stopped: false }) });
    await evaluateExperiment(f.rpc, ID, { autoStop: false });
    expect((f.calls.find((c) => c.fn === "experiments_api_save_analysis")!.args as { p: { stop?: unknown } }).p.stop).toBeUndefined();
    const g = fakeRpc({ experiments_api_get: () => getResult({ status: "stopped" }), experiments_api_counts: () => counts, experiments_api_save_analysis: () => ({ analysisId: AN, stopped: false }) });
    await evaluateExperiment(g.rpc, ID);
    expect((g.calls.find((c) => c.fn === "experiments_api_save_analysis")!.args as { p: { stop?: unknown } }).p.stop).toBeUndefined();
  });

  test("nothing is appended when counts and recommendation are unchanged since the last snapshot", async () => {
    const first = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_counts: () => goodCounts(), experiments_api_save_analysis: () => ({ analysisId: AN, stopped: false }) });
    const a = await evaluateExperiment(first.rpc, ID);
    const latest = { id: AN, recommendation: "ship", counts: a.analysis.counts, asOf: new Date().toISOString() };
    const f = fakeRpc({ experiments_api_get: () => getResult({ latestAnalysis: latest }), experiments_api_counts: () => goodCounts(), experiments_api_save_analysis: () => ({ analysisId: "new", stopped: false }) });
    const out = await evaluateExperiment(f.rpc, ID);
    expect(out.saved).toBe(false);
    expect(out.analysisId).toBe(AN);
    expect(f.count("experiments_api_save_analysis")).toBe(0);
  });

  test("a planned experiment cannot be evaluated; a changed definition hash is refused", async () => {
    const planned = fakeRpc({ experiments_api_get: () => getResult({ status: "planned", startedAt: null, definitionHash: null }) });
    await expect(evaluateExperiment(planned.rpc, ID)).rejects.toThrow("experiments:not_started");
    const changed = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_counts: () => ({ ...goodCounts(), definitionHash: "x".repeat(64) }) });
    await expect(evaluateExperiment(changed.rpc, ID)).rejects.toThrow("experiments:definition_changed");
  });

  test("start re-validates the stored definition before asking SQL, and refuses an incomplete one", async () => {
    const incomplete = clone(baseDefinition());
    incomplete.guardrails = [];
    const f = fakeRpc({ experiments_api_get: () => getResult({ definition: incomplete }), experiments_api_start: () => ({ status: "running" }) });
    await expect(startExperiment(f.rpc, ID, "start-key-001")).rejects.toThrow(/missing_guardrail/);
    expect(f.count("experiments_api_start")).toBe(0);
    const ok = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_start: () => ({ status: "running", startedAt: "x", definitionHash: "h" }) });
    await startExperiment(ok.rpc, ID, "start-key-002");
    expect(ok.count("experiments_api_start")).toBe(1);
  });

  const stored = (recommendation: string, blocking = false, reasonCodes: string[] = []) => ({
    id: AN,
    recommendation,
    blocking,
    result: {
      recommendation,
      blocking,
      winner: recommendation === "ship" ? "benefit" : null,
      reasonCodes,
      reasons: ["fixture"],
      comparisons: [{ variant: "benefit", diff: 0.04, ci: { low: 0.01, high: 0.07, level: 0.95 }, control: { rate: 0.1, exposed: 1000 }, treatment: { rate: 0.14, exposed: 1000 } }],
    },
  });

  test("record_decision: ship against a non-ship snapshot is refused before SQL; a blocking snapshot can only be stopped", async () => {
    const f = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_get_analysis: () => stored("extend"), experiments_api_record_decision: () => ({ decisionId: "d" }) });
    await expect(recordExperimentDecision(f.rpc, { experimentId: ID, analysisId: AN, decision: "ship" }, "dec-key-0001")).rejects.toBeInstanceOf(DecisionRefusal);
    expect(f.count("experiments_api_record_decision")).toBe(0);
    const g = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_get_analysis: () => stored("stop", true, ["guardrail_breached"]), experiments_api_record_decision: () => ({ decisionId: "d" }) });
    await expect(recordExperimentDecision(g.rpc, { experimentId: ID, analysisId: AN, decision: "inconclusive", overrideReason: "x".repeat(30) }, "dec-key-0002")).rejects.toBeInstanceOf(DecisionRefusal);
    await recordExperimentDecision(g.rpc, { experimentId: ID, analysisId: AN, decision: "stop" }, "dec-key-0003");
    expect(g.count("experiments_api_record_decision")).toBe(1);
  });

  test("record_decision passes the observation ids, the override reason and a deterministic learning artifact to SQL", async () => {
    const OBS = "33333333-3333-4333-8333-333333333333";
    const f = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_get_analysis: () => stored("ship"), experiments_api_record_decision: () => ({ decisionId: "d", learningId: "l", hypothesisOutcome: "supported", growthDecisionId: "g", observationsCited: 1 }) });
    const out = await recordExperimentDecision(f.rpc, { experimentId: ID, analysisId: AN, decision: "ship", observationIds: [OBS], decidedBy: "operator:test" }, "dec-key-0004");
    expect(out.hypothesisOutcome).toBe("supported");
    const sent = f.calls.find((c) => c.fn === "experiments_api_record_decision")!.args as { p: { observation_ids: string[]; decided_by: string; learning: { kind: string; conclusive: boolean; statement: string } } };
    expect(sent.p.observation_ids).toEqual([OBS]);
    expect(sent.p.decided_by).toBe("operator:test");
    expect(sent.p.learning.kind).toBe("adopt_variant");
    expect(sent.p.learning.conclusive).toBe(true);
    expect(sent.p.learning.statement).toContain("Hypothesis supported");
  });

  test("the HTTP verb turns a refused decision into 422 with the rule codes", async () => {
    const f = fakeRpc({ experiments_api_get: () => getResult(), experiments_api_get_analysis: () => stored("extend") });
    const r = await handleExperimentsRequest(req("record_decision", { experiment_id: ID, analysis_id: AN, decision: "ship" }, { headers: { "idempotency-key": "dec-key-0005" } }), "record_decision", { rpc: f.rpc, token: TOKEN });
    expect(r.status).toBe(422);
    const j = await r.json();
    expect(j.error).toBe("decision_refused");
    expect(j.issues[0].code).toBe("ship_not_supported");
  });

  test("the cron sweep evaluates every running experiment and reports the ones it stopped", async () => {
    const counts = goodCounts({ benefit: { exposed: 1000, metrics: { signup_started: 140, bounced: 260 } } });
    const f = fakeRpc({
      experiments_api_list: () => ({ experiments: [{ id: ID, key: "exp-cta-label" }, { id: "44444444-4444-4444-8444-444444444444", key: "exp-broken" }] }),
      experiments_api_get: (a) => {
        if ((a.p as { experiment_id: string }).experiment_id === ID) return getResult();
        throw new Error("boom");
      },
      experiments_api_counts: () => counts,
      experiments_api_save_analysis: () => ({ analysisId: AN, stopped: true }),
    });
    const out = await sweepRunning(f.rpc);
    expect(out).toEqual({ checked: 2, stopped: ["exp-cta-label"], errors: 1 });
    expect(f.calls[0]!.args).toEqual({ p: { status: "running", limit: 200 } });
  });
});

test.describe("experiments: public exposure endpoint", () => {
  const cookie = `${ANON_COOKIE}=${"ab".repeat(16)}`;
  const config = {
    experiments: [
      { key: "exp-cta-label", status: "running", salt: "salt-abcdef12", unit: "anonymous", surface: "copy.cta_label", layer: { key: "layer-landing", start: 0, end: 10_000 }, variants: [{ key: "control", weight: 1, isControl: true }, { key: "benefit", weight: 1, isControl: false }], population: {} },
      { key: "exp-user-unit", status: "running", salt: "salt-userunit", unit: "user", surface: "order.home_modules", layer: { key: "layer-home", start: 0, end: 10_000 }, variants: [{ key: "control", weight: 1, isControl: true }, { key: "b", weight: 1, isControl: false }], population: {} },
    ],
  };
  const post = (kind: string, body: unknown, headers: Record<string, string> = {}) =>
    new Request(`http://localhost/api/experiments/${kind}`, { method: "POST", headers: { "content-type": "application/json", cookie, host: "localhost", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

  test.beforeEach(() => resetConfigCache());

  test("the server recomputes the variant: the client cannot choose it, and only a hash is stored", async () => {
    const f = fakeRpc({ experiments_api_running_config: () => config, experiments_api_log_exposure: () => ({ logged: true, reason: "logged" }) });
    const r = await handlePublicEvent(post("exposure", { experiment: "exp-cta-label" }), "exposure", { rpc: f.rpc, getUserId: async () => null });
    expect(r.status).toBe(200);
    expect((await r.json()).logged).toBe(true);
    const sent = f.calls.find((c) => c.fn === "experiments_api_log_exposure")!.args.p as { exp_key: string; subject_hash: string; variant: string };
    const subject = `a:${"ab".repeat(16)}`;
    expect(sent.variant).toBe(assign({ key: "exp-cta-label", salt: "salt-abcdef12", status: "running", unit: "anonymous", layer: { key: "layer-landing", start: 0, end: 10_000 }, variants: [{ key: "control", weight: 1, isControl: true }, { key: "benefit", weight: 1 }] }, subject).variant);
    expect(sent.subject_hash).toBe(hashSubject("salt-abcdef12", subject));
    expect(JSON.stringify(f.calls)).not.toContain("ab".repeat(16));
  });

  test("a body that tries to supply a variant or a subject is rejected", async () => {
    const f = fakeRpc({ experiments_api_running_config: () => config });
    for (const body of [{ experiment: "exp-cta-label", variant: "benefit" }, { experiment: "exp-cta-label", subject: "x".repeat(20) }, { experiment: "Not A Key" }, {}]) {
      const r = await handlePublicEvent(post("exposure", body), "exposure", { rpc: f.rpc, getUserId: async () => null });
      expect(r.status).toBe(400);
    }
    expect(f.count("experiments_api_log_exposure")).toBe(0);
  });

  test("oversized or malformed bodies, wrong methods, and cross-site posts do nothing", async () => {
    const f = fakeRpc({ experiments_api_running_config: () => config, experiments_api_log_exposure: () => ({ logged: true, reason: "logged" }) });
    const deps = { rpc: f.rpc, getUserId: async () => null };
    expect((await handlePublicEvent(post("exposure", "x".repeat(3000)), "exposure", deps)).status).toBe(413);
    expect((await handlePublicEvent(post("exposure", "{nope"), "exposure", deps)).status).toBe(400);
    expect((await handlePublicEvent(new Request("http://localhost/x", { method: "GET" }), "exposure", deps)).status).toBe(405);
    const cross = await handlePublicEvent(post("exposure", { experiment: "exp-cta-label" }, { "sec-fetch-site": "cross-site" }), "exposure", deps);
    expect(cross.status).toBe(204);
    const wrongOrigin = await handlePublicEvent(post("exposure", { experiment: "exp-cta-label" }, { origin: "https://evil.example" }), "exposure", deps);
    expect(wrongOrigin.status).toBe(204);
    expect(f.count("experiments_api_log_exposure")).toBe(0);
    const same = await handlePublicEvent(post("exposure", { experiment: "exp-cta-label" }, { "sec-fetch-site": "same-origin" }), "exposure", deps);
    expect(same.status).toBe(200);
  });

  test("no cookie means no exposure (the subject is never invented); an unknown experiment is a quiet 204", async () => {
    const f = fakeRpc({ experiments_api_running_config: () => config, experiments_api_log_exposure: () => ({ logged: true, reason: "logged" }) });
    const deps = { rpc: f.rpc, getUserId: async () => null };
    const noCookie = await handlePublicEvent(new Request("http://localhost/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ experiment: "exp-cta-label" }) }), "exposure", deps);
    expect(noCookie.status).toBe(200);
    expect((await noCookie.json()).logged).toBe(false);
    expect((await handlePublicEvent(post("exposure", { experiment: "exp-ghost-one" }), "exposure", deps)).status).toBe(204);
    expect(f.count("experiments_api_log_exposure")).toBe(0);
  });

  test("a user-unit experiment needs a signed-in user and uses the user id, not the cookie", async () => {
    const f = fakeRpc({ experiments_api_running_config: () => config, experiments_api_log_exposure: () => ({ logged: true, reason: "logged" }) });
    const signedOut = await handlePublicEvent(post("exposure", { experiment: "exp-user-unit" }), "exposure", { rpc: f.rpc, getUserId: async () => null });
    expect((await signedOut.json()).logged).toBe(false);
    expect(f.count("experiments_api_log_exposure")).toBe(0);
    resetConfigCache();
    await handlePublicEvent(post("exposure", { experiment: "exp-user-unit" }), "exposure", { rpc: f.rpc, getUserId: async () => "user-123" });
    const sent = f.calls.find((c) => c.fn === "experiments_api_log_exposure")!.args.p as { subject_hash: string };
    expect(sent.subject_hash).toBe(hashSubject("salt-userunit", "u:user-123"));
  });

  test("metric events carry only {experiment, metric}; an undeclared metric (SQL refusal) never breaks the page", async () => {
    const f = fakeRpc({
      experiments_api_running_config: () => config,
      experiments_api_record_metric: (a) => {
        if ((a.p as { metric: string }).metric === "eligible_for_award") throw new Error("experiments:undeclared_metric");
        return { recorded: true, reason: "recorded" };
      },
    });
    const deps = { rpc: f.rpc, getUserId: async () => null };
    const ok = await handlePublicEvent(post("metric", { experiment: "exp-cta-label", metric: "signup_started" }), "metric", deps);
    expect((await ok.json()).recorded).toBe(true);
    const bad = await handlePublicEvent(post("metric", { experiment: "exp-cta-label", metric: "eligible_for_award" }), "metric", deps);
    expect(bad.status).toBe(204);
    expect((await handlePublicEvent(post("metric", { experiment: "exp-cta-label" }), "metric", deps)).status).toBe(400);
  });

  test("server code can attribute a metric to a known user for user-unit experiments only, by hash", async () => {
    const f = fakeRpc({ experiments_api_running_config: () => config, experiments_api_record_metric: () => ({ recorded: true, reason: "recorded" }) });
    const ok = await logMetricForUser(f.rpc, "exp-user-unit", "unsubscribed", "user-123");
    expect(ok.recorded).toBe(true);
    const sent = f.calls.find((c) => c.fn === "experiments_api_record_metric")!.args.p as { subject_hash: string; metric: string };
    expect(sent.subject_hash).toBe(hashSubject("salt-userunit", "u:user-123"));
    expect(JSON.stringify(f.calls)).not.toContain("user-123");
    expect((await logMetricForUser(f.rpc, "exp-cta-label", "unsubscribed", "user-123")).reason).toBe("not_user_unit");
    expect((await logMetricForUser(f.rpc, "exp-ghost-one", "unsubscribed", "user-123")).reason).toBe("not_running");
    expect(f.count("experiments_api_record_metric")).toBe(1);
  });

  test("a database failure while loading the config yields no experiments, never an error page", async () => {
    const f = fakeRpc({ experiments_api_running_config: () => { throw new Error("db down"); } });
    const r = await handlePublicEvent(post("exposure", { experiment: "exp-cta-label" }), "exposure", { rpc: f.rpc, getUserId: async () => null });
    expect(r.status).toBe(204);
  });
});

test.describe("experiments: the database door", () => {
  test("guardRpc refuses any function outside the allowlist for each door", async () => {
    const inner: ExperimentsRpc = async () => ({ data: {}, error: null });
    expect(() => guardRpc(inner, PUBLIC_RPC)("experiments_api_define", {})).toThrow(/not allowed/);
    expect(() => guardRpc(inner, PUBLIC_RPC)("experiments_api_record_decision", {})).toThrow(/not allowed/);
    expect(() => guardRpc(inner, PUBLIC_RPC)("growth_api_record_decision", {})).toThrow(/not allowed/);
    expect(() => guardRpc(inner, OPERATOR_RPC)("growth_api_record_experiment", {})).toThrow(/not allowed/);
    expect(() => guardRpc(inner, OPERATOR_RPC)("experiments_api_log_exposure", {})).toThrow(/not allowed/);
    expect(() => guardRpc(inner, CRON_RPC)("experiments_api_record_decision", {})).toThrow(/not allowed/);
    expect(() => guardRpc(inner, CRON_RPC)("experiments_api_define", {})).toThrow(/not allowed/);
    expect(() => guardRpc(inner, CRON_RPC)("experiments_api_list", {})).not.toThrow();
  });
});
