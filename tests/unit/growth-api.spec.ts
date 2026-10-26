import { expect, test } from "@playwright/test";
import { handleGrowthRequest, RATE_LIMIT_PER_MINUTE } from "../../src/lib/growth/handler";
import { guardRpc, OPERATOR_RPC, CRON_ONLY_RPC, type GrowthRpc } from "../../src/lib/growth/db";
import { deriveIdempotencyKey, stableStringify } from "../../src/lib/growth/canonical";
import { VERBS } from "../../src/lib/growth/verbs";

const TOKEN = "k".repeat(40);
const UUID = "123e4567-e89b-42d3-a456-426614174000";

interface Call {
  fn: string;
  args: Record<string, unknown>;
}
/** In-memory stand-in for the SQL layer that models only the contract the HTTP layer relies on: idempotent replay + audit. */
function fakeDb(opts: { rateCount?: number; failWith?: { message: string; code?: string }; failAudit?: boolean } = {}) {
  const calls: Call[] = [];
  const store = new Map<string, unknown>();
  const audits: Array<Record<string, unknown>> = [];
  const rpc: GrowthRpc = async (fn, args) => {
    calls.push({ fn, args });
    if (fn === "growth_api_rate_count") return { data: { count: opts.rateCount ?? 0 }, error: null };
    if (fn === "growth_api_audit") {
      if (opts.failAudit) return { data: null, error: { message: "audit down" } };
      audits.push((args.p as Record<string, unknown>));
      return { data: { auditId: "a" }, error: null };
    }
    if (opts.failWith) return { data: null, error: opts.failWith };
    if (typeof args.p_key === "string") {
      const k = `${fn}:${args.p_key}`;
      if (store.has(k)) return { data: { ...(store.get(k) as object), replayed: true }, error: null };
      const out = { ok: true, n: store.size + 1 };
      store.set(k, out);
      return { data: out, error: null };
    }
    return { data: { read: true }, error: null };
  };
  return { rpc, calls, audits };
}
const post = (verb: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://x.test/api/growth/${verb}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { authorization: `Bearer ${TOKEN}`, ...headers } });
const get = (verb: string, qs = "") => new Request(`http://x.test/api/growth/${verb}${qs}`, { method: "GET", headers: { authorization: `Bearer ${TOKEN}` } });

const signal = { source_slug: "internal.analytics", kind: "event_count", signal_key: "k1", occurred_on: "2026-03-09", value: 9, distinct_users: 9, user_derived: true };

test.describe("growth: operator HTTP API", () => {
  test("a valid write passes through to exactly one allowlisted function with the idempotency key, and is audited", async () => {
    const db = fakeDb();
    const res = await handleGrowthRequest(post("record_signal", signal, { "idempotency-key": "idem-0001-a" }), "record_signal", { rpc: db.rpc, token: TOKEN });
    expect(res.status).toBe(200);
    const writes = db.calls.filter((c) => c.fn === "growth_api_record_signal");
    expect(writes).toHaveLength(1);
    expect(writes[0]!.args.p_key).toBe("idem-0001-a");
    expect((writes[0]!.args.p as Record<string, unknown>).idempotency_key).toBeUndefined();
    expect(db.audits).toHaveLength(1);
    expect(db.audits[0]).toMatchObject({ verb: "record_signal", outcome: "ok", http_status: 200, idem_key: "idem-0001-a" });
    // the audit row never stores the request body
    expect(JSON.stringify(db.audits[0])).not.toContain("internal.analytics");
  });

  test("retrying the same write with the same key replays and does not duplicate", async () => {
    const db = fakeDb();
    const run = () => handleGrowthRequest(post("record_signal", signal, { "idempotency-key": "idem-0001-a" }), "record_signal", { rpc: db.rpc, token: TOKEN });
    const a = await (await run()).json();
    const b = await (await run()).json();
    expect(a.result.replayed).toBeUndefined();
    expect(b.result.replayed).toBe(true);
    expect(a.result.n).toBe(b.result.n);
    expect(db.audits.map((x) => x.outcome)).toEqual(["ok", "replayed"]);
  });

  test("the key may also come in the body; it is stripped before reaching SQL", async () => {
    const db = fakeDb();
    const res = await handleGrowthRequest(post("record_signal", { ...signal, idempotency_key: "body-key-0001" }), "record_signal", { rpc: db.rpc, token: TOKEN });
    expect(res.status).toBe(200);
    expect(db.calls.find((c) => c.fn === "growth_api_record_signal")!.args.p_key).toBe("body-key-0001");
  });

  test("a write without an idempotency key is refused before any write", async () => {
    const db = fakeDb();
    const res = await handleGrowthRequest(post("record_signal", signal), "record_signal", { rpc: db.rpc, token: TOKEN });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("idempotency_key_required");
    expect(db.calls.some((c) => c.fn === "growth_api_record_signal")).toBe(false);
    expect(db.audits[0]).toMatchObject({ outcome: "rejected", http_status: 400 });
  });

  test("every body is zod validated: unknown keys, wrong types, bad enums and bad ids are rejected", async () => {
    const bad: Array<[string, unknown]> = [
      ["record_signal", { ...signal, extra: 1 }],
      ["record_signal", { ...signal, value: "9" }],
      ["record_signal", { ...signal, occurred_on: "yesterday" }],
      ["record_decision", { kind: "delete_users", subject_type: "other", summary: "x", rationale: "y" }],
      ["checkpoint_run", { run_id: "not-a-uuid" }],
      ["create_content_version", { asset_id: UUID, title: "t", body: "" }],
      ["create_content_asset", { slug: "Bad Slug", kind: "guide", title: "t" }],
      ["record_internal_link", { from_asset_id: UUID, to_path: "https://evil.example/x", anchor_text: "a" }],
      ["upsert_partner", { slug: "p", name: "n", kind: "other", public_url: "http://insecure.example" }],
      ["record_observation", { demand_object_id: UUID, obs_key: "o", metric: "searches", value: 1, observed_on: "2026-03-09" }],
    ];
    for (const [verb, body] of bad) {
      const db = fakeDb();
      const res = await handleGrowthRequest(post(verb, body, { "idempotency-key": "idem-0001-a" }), verb, { rpc: db.rpc, token: TOKEN });
      expect(res.status, verb).toBe(400);
      expect(db.calls.filter((c) => c.fn.startsWith("growth_api_") && !["growth_api_rate_count", "growth_api_audit"].includes(c.fn))).toHaveLength(0);
      // validation errors never echo submitted values
      expect(JSON.stringify(await res.json())).not.toContain("delete_users");
    }
  });

  test("invalid JSON and oversized bodies are rejected", async () => {
    const db = fakeDb();
    expect((await handleGrowthRequest(post("record_signal", "{not json", { "idempotency-key": "idem-0001-a" }), "record_signal", { rpc: db.rpc, token: TOKEN })).status).toBe(400);
    const huge = JSON.stringify({ ...signal, dims: { blob: "x".repeat(300_000) } });
    expect((await handleGrowthRequest(post("record_signal", huge, { "idempotency-key": "idem-0001-a" }), "record_signal", { rpc: db.rpc, token: TOKEN })).status).toBe(413);
    expect((await handleGrowthRequest(post("record_signal", "[1,2]", { "idempotency-key": "idem-0001-a" }), "record_signal", { rpc: db.rpc, token: TOKEN })).status).toBe(400);
  });

  test("rate limit: over the per-minute budget is 429 and audited", async () => {
    const db = fakeDb({ rateCount: RATE_LIMIT_PER_MINUTE });
    const res = await handleGrowthRequest(get("read_state"), "read_state", { rpc: db.rpc, token: TOKEN });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
    expect(db.audits[0]).toMatchObject({ outcome: "rate_limited", http_status: 429 });
    expect(db.calls.some((c) => c.fn === "growth_api_read_state")).toBe(false);
    const ok = fakeDb({ rateCount: RATE_LIMIT_PER_MINUTE - 1 });
    expect((await handleGrowthRequest(get("read_state"), "read_state", { rpc: ok.rpc, token: TOKEN })).status).toBe(200);
  });

  test("read verbs accept GET; write verbs do not", async () => {
    const db = fakeDb();
    expect((await handleGrowthRequest(get("read_state"), "read_state", { rpc: db.rpc, token: TOKEN })).status).toBe(200);
    expect((await handleGrowthRequest(get("resume"), "resume", { rpc: db.rpc, token: TOKEN })).status).toBe(200);
    expect((await handleGrowthRequest(get("record_signal"), "record_signal", { rpc: db.rpc, token: TOKEN })).status).toBe(405);
    const put = new Request("http://x.test/api/growth/read_state", { method: "DELETE", headers: { authorization: `Bearer ${TOKEN}` } });
    expect((await handleGrowthRequest(put, "read_state", { rpc: db.rpc, token: TOKEN })).status).toBe(405);
  });

  test("business-rule errors from SQL map to 4xx; unknown failures are 500 without leaking details", async () => {
    for (const [msg, status] of [["growth:decision_requires_evidence", 422], ["growth:not_found", 404], ["growth:idempotency_key_reused", 409], ["growth:source_not_connected", 422], ["growth:missing_kind", 400]] as const) {
      const db = fakeDb({ failWith: { message: msg } });
      const res = await handleGrowthRequest(post("record_signal", signal, { "idempotency-key": "idem-0001-a" }), "record_signal", { rpc: db.rpc, token: TOKEN });
      expect(res.status, msg).toBe(status);
      expect(db.audits.at(-1)!.http_status).toBe(status);
    }
    const db = fakeDb({ failWith: { message: 'relation "secret_table" does not exist', code: "42P01" } });
    const res = await handleGrowthRequest(post("record_signal", signal, { "idempotency-key": "idem-0001-a" }), "record_signal", { rpc: db.rpc, token: TOKEN });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret_table");
    expect(db.audits.at(-1)).toMatchObject({ outcome: "error", http_status: 500 });
    const cv = fakeDb({ failWith: { message: "violates check constraint", code: "23514" } });
    expect((await handleGrowthRequest(post("record_signal", signal, { "idempotency-key": "idem-0001-a" }), "record_signal", { rpc: cv.rpc, token: TOKEN })).status).toBe(422);
  });

  test("if the audit write fails the response says so", async () => {
    const db = fakeDb({ failAudit: true });
    const res = await handleGrowthRequest(post("record_signal", signal, { "idempotency-key": "idem-0001-a" }), "record_signal", { rpc: db.rpc, token: TOKEN });
    expect((await res.json()).auditWarning).toBe("audit_write_failed");
  });

  test("an unreachable database is 503, not a crash", async () => {
    const rpc: GrowthRpc = async () => ({ data: null, error: { message: "down" } });
    expect((await handleGrowthRequest(get("read_state"), "read_state", { rpc, token: TOKEN })).status).toBe(503);
  });
});

test.describe("growth: idempotency keys", () => {
  test("stable stringify is key-order independent, so equal payloads get equal derived keys", () => {
    expect(stableStringify({ a: 1, b: { c: 2, d: [1, { y: 1, x: 2 }] } })).toBe(stableStringify({ b: { d: [1, { x: 2, y: 1 }], c: 2 }, a: 1 }));
    expect(deriveIdempotencyKey("sig", { a: 1, b: 2 })).toBe(deriveIdempotencyKey("sig", { b: 2, a: 1 }));
    expect(deriveIdempotencyKey("sig", { a: 1 })).not.toBe(deriveIdempotencyKey("sig", { a: 2 }));
  });

  test("derived keys satisfy the 8-128 character rule", () => {
    const k = deriveIdempotencyKey("a-very-long-prefix-".repeat(5), { x: 1 });
    expect(k.length).toBeGreaterThanOrEqual(8);
    expect(k.length).toBeLessThanOrEqual(128);
  });

  test("every write verb declares an optional idempotency_key in its schema (so the contract is uniform)", () => {
    for (const [name, def] of Object.entries(VERBS)) {
      if (def.kind !== "write") continue;
      const shapeSource = (def.schema as unknown as { _zod?: { def?: { shape?: Record<string, unknown> } } })._zod?.def?.shape;
      // refine() wraps the schema; unwrap one level when present
      const inner = (def.schema as unknown as { _zod?: { def?: { in?: { _zod?: { def?: { shape?: Record<string, unknown> } } } } } })._zod?.def?.in?._zod?.def?.shape;
      expect(Boolean((shapeSource ?? inner)?.idempotency_key), name).toBe(true);
    }
  });
});

test.describe("growth: database door", () => {
  test("guardRpc refuses every function outside its allowlist", async () => {
    const inner: GrowthRpc = async () => ({ data: 1, error: null });
    const op = guardRpc(inner, OPERATOR_RPC);
    for (const fn of ["confirm_referral", "claim_referral", "record_learner_evidence", "m3_observe_source", "growth_sense_events", "request_account_deletion", "set_plan", "exec_sql", "growth_api_nonexistent"]) {
      expect(() => op(fn, {}), fn).toThrow(/not allowed/);
    }
    await expect(op("growth_api_read_state", {})).resolves.toEqual({ data: 1, error: null });
  });

  test("the operator allowlist contains only growth_api_* and the cron-only list contains no verbs", () => {
    for (const fn of OPERATOR_RPC) expect(fn).toMatch(/^growth_api_[a-z_]+$/);
    for (const fn of CRON_ONLY_RPC) expect(fn).toMatch(/^growth_(sense|purge)_[a-z_]+$/);
    for (const fn of CRON_ONLY_RPC) expect((OPERATOR_RPC as readonly string[]).includes(fn)).toBe(false);
  });
});
