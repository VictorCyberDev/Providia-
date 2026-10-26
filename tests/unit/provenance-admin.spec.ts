import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { runAdminAction, type AdminStore } from "../../src/lib/sources/admin-actions";

/**
 * An in-memory model of the SQL functions the actions call (0043, 0097): same transitions, same guards, same audit rows.
 * It lets the tests walk the whole workflow (submitted -> reviewed -> applied or rejected) and check idempotency and audit.
 */
function world() {
  const audit: Array<{ subject: string; action: string; actor: string }> = [];
  const flags = new Map<number, { state: string; cycle: string; fact: string; reason: string }>();
  const domains = new Map<number, { state: string }>([[1, { state: "unverified" }]]);
  const corrections = new Map<number, { state: string; cycle_id: string | null; fact: string }>([
    [10, { state: "submitted", cycle_id: "cycle:a-1", fact: "deadline" }],
    [11, { state: "submitted", cycle_id: null, fact: "provider" }],
  ]);
  const applied = new Map<number, number>();
  const evidence: Array<{ id: number; cycle: string; fact: string; review: string; source: number }> = [];
  const ownership = new Map<number, { provider_id: string; relation: string }>();
  const sources = new Map<number, { cycle: string; official: boolean; tier: number }>([[100, { cycle: "cycle:a-1", official: true, tier: 1 }], [101, { cycle: "cycle:a-1", official: false, tier: 4 }], [200, { cycle: "cycle:b-1", official: true, tier: 1 }]]);
  const verifiedDomainFor = new Set<number>([100]);
  const rpcCalls: string[] = [];
  const stored = { calls: [] as Array<{ fn: string; args: Record<string, unknown> }> };

  const store: AdminStore = {
    async flag(id) { const f = flags.get(id); return f ? { flag_state: f.state } : null; },
    async domain(id) { const d = domains.get(id); return d ? { verification_state: d.state } : null; },
    async correction(id) { const c = corrections.get(id); return c ? { state: c.state, cycle_id: c.cycle_id } : null; },
    async applied(id) { return applied.has(id); },
    async ownership(id) { return ownership.get(id) ?? null; },
    async rpc(fn, args) {
      rpcCalls.push(fn);
      stored.calls.push({ fn, args });
      const actor = String(args.p_actor_ref ?? "");
      if (!actor.trim()) throw new Error("an actor reference is required");
      switch (fn) {
        case "source_clear_fact_flag": {
          const f = flags.get(Number(args.p_flag_id));
          if (!f) throw new Error("Unknown fact flag");
          if (f.state !== "open") throw new Error("a fact flag can only be cleared once");
          f.state = "cleared"; audit.push({ subject: `fact_flag:${args.p_flag_id}`, action: "cleared", actor });
          return null;
        }
        case "source_set_domain_verification": {
          const d = domains.get(Number(args.p_domain_id));
          if (!d) throw new Error("Unknown provider domain");
          if (args.p_state !== "unverified" && !args.p_basis) throw new Error("verification needs an editorial actor and a stated basis");
          d.state = String(args.p_state); audit.push({ subject: `provider_domain:${args.p_domain_id}`, action: `verification:${args.p_state}`, actor });
          return null;
        }
        case "source_review_correction": {
          const c = corrections.get(Number(args.p_correction_id));
          if (!c) throw new Error("Unknown correction");
          const ok = (c.state === "submitted" && ["under_review", "rejected", "withdrawn"].includes(String(args.p_to_state))) || (c.state === "under_review" && ["accepted", "rejected", "withdrawn"].includes(String(args.p_to_state)));
          if (!ok) throw new Error(`invalid correction transition ${c.state} -> ${args.p_to_state}`);
          c.state = String(args.p_to_state);
          audit.push({ subject: `correction:${args.p_correction_id}`, action: `state:${c.state}`, actor });
          if (c.state === "accepted" && c.cycle_id) { const id = flags.size + 1; flags.set(id, { state: "open", cycle: c.cycle_id, fact: c.fact, reason: `accepted provider correction #${args.p_correction_id} awaits evidence review` }); return id; }
          return null;
        }
        case "provenance_apply_correction": {
          const id = Number(args.p_correction_id);
          const c = corrections.get(id);
          if (!c) throw new Error("Unknown correction");
          if (applied.has(id)) return applied.get(id)!;
          if (c.state !== "accepted") throw new Error("only an accepted correction can be applied");
          if (!c.cycle_id) throw new Error("a correction that names no listing has no evidence to record");
          const s = sources.get(Number(args.p_source_id));
          if (!s) throw new Error("Unknown source");
          if (s.cycle !== c.cycle_id) throw new Error("the source does not belong to the correction's listing");
          if (!s.official || s.tier > 2) throw new Error("evidence must come from an official source (tier 1 or 2)");
          const ev = { id: evidence.length + 1, cycle: c.cycle_id, fact: c.fact, review: "reviewed", source: s && Number(args.p_source_id) };
          evidence.push(ev); applied.set(id, ev.id);
          for (const f of flags.values()) if (f.cycle === c.cycle_id && f.fact === c.fact && f.state === "open" && f.reason.includes(`#${id} `)) f.state = "cleared";
          audit.push({ subject: `correction:${id}`, action: "applied", actor });
          return ev.id;
        }
        case "source_set_ownership": {
          const sid = Number(args.p_source_id);
          if (!sources.has(sid)) throw new Error("Unknown source");
          if (args.p_relation === "owner" && !verifiedDomainFor.has(sid)) throw new Error("owner requires the source host to be under a verified domain of the provider");
          ownership.set(sid, { provider_id: String(args.p_provider_id), relation: String(args.p_relation) });
          audit.push({ subject: `source_ownership:${sid}`, action: `set:${args.p_relation}`, actor });
          return null;
        }
      }
      throw new Error("unknown function");
    },
  };
  return { store, audit, flags, domains, corrections, evidence, ownership, rpcCalls, stored };
}

const ADMIN = "11111111-1111-1111-1111-111111111111";
const run = (w: ReturnType<typeof world>, body: unknown, actor: string | null = ADMIN) => runAdminAction(w.store, actor, body);

test.describe("sources console actions: access and validation", () => {
  test("no actor means no action and no database call", async () => {
    const w = world();
    const r = await run(w, { action: "clear_flag", flagId: 1, note: "reviewed" }, null);
    expect(r.status).toBe(401);
    expect(w.rpcCalls).toEqual([]);
  });

  test("unknown actions, extra fields, bad ids and missing notes are refused before the database", async () => {
    const w = world();
    for (const body of [
      { action: "delete_everything" },
      { action: "clear_flag", flagId: 1, note: "reviewed", actor: "admin:other" },
      { action: "clear_flag", flagId: "1; drop table x", note: "reviewed" },
      { action: "clear_flag", flagId: -3, note: "reviewed" },
      { action: "clear_flag", flagId: 1, note: "" },
      { action: "set_domain_verification", domainId: 1, state: "verified" },
      { action: "set_domain_verification", domainId: 1, state: "trusted", basis: "because" },
      { action: "review_correction", correctionId: 10, to: "accepted" },
      { action: "review_correction", correctionId: 10, to: "applied", note: "x" },
      { action: "apply_correction", correctionId: 10, sourceId: 100 },
      { action: "set_ownership", sourceId: 100, providerId: "acme", relation: "owner", basis: "ok" },
      { action: "set_ownership", sourceId: 100, providerId: "provider:acme", relation: "boss", basis: "ok" },
      null,
      "text",
    ]) {
      const r = await run(w, body);
      expect(r.status, JSON.stringify(body)).toBe(400);
    }
    expect(w.rpcCalls).toEqual([]);
  });

  test("the actor recorded is the signed-in admin, never a value from the request", async () => {
    const w = world();
    w.flags.set(1, { state: "open", cycle: "cycle:a-1", fact: "deadline", reason: "r" });
    await run(w, { action: "clear_flag", flagId: 1, note: "Checked the official page" });
    expect(w.stored.calls[0].args.p_actor_ref).toBe(`admin:${ADMIN}`);
    expect(w.audit[0].actor).toBe(`admin:${ADMIN}`);
  });

  test("the routes sit behind the admin check", () => {
    for (const f of ["src/app/api/sources/admin/route.ts", "src/app/api/sources/admin/action/route.ts"]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).toContain("adminOnly(request)");
      expect(src.indexOf("adminOnly(request)"), f).toBeLessThan(src.search(/loadAdminConsole\(|runAdminAction\(/));
    }
  });
});

test.describe("sources console actions: flags and domains", () => {
  test("clearing a flag needs a note, works once, and repeating it changes nothing", async () => {
    const w = world();
    w.flags.set(1, { state: "open", cycle: "cycle:a-1", fact: "deadline", reason: "r" });
    expect((await run(w, { action: "clear_flag", flagId: 1, note: "Official page confirms the date" })).body).toMatchObject({ ok: true, outcome: "done" });
    expect(w.flags.get(1)!.state).toBe("cleared");
    const again = await run(w, { action: "clear_flag", flagId: 1, note: "again" });
    expect(again.body).toMatchObject({ ok: true, outcome: "already" });
    expect(w.audit.filter((a) => a.action === "cleared")).toHaveLength(1);
  });

  test("an unknown flag is a 404", async () => {
    expect((await run(world(), { action: "clear_flag", flagId: 999, note: "reviewed" })).status).toBe(404);
  });

  test("domain verification needs a basis, is audited, and is idempotent", async () => {
    const w = world();
    expect((await run(w, { action: "set_domain_verification", domainId: 1, state: "verified", basis: "" })).status).toBe(400);
    expect((await run(w, { action: "set_domain_verification", domainId: 1, state: "verified", basis: "Linked from the official national register" })).body).toMatchObject({ outcome: "done" });
    expect(w.domains.get(1)!.state).toBe("verified");
    expect((await run(w, { action: "set_domain_verification", domainId: 1, state: "verified", basis: "Linked from the official national register" })).body).toMatchObject({ outcome: "already" });
    expect(w.audit.filter((a) => a.action === "verification:verified")).toHaveLength(1);
    expect((await run(w, { action: "set_domain_verification", domainId: 99, state: "verified", basis: "Looked fine to me" })).status).toBe(404);
  });
});

test.describe("provider network correction workflow, end to end", () => {
  test("submitted -> under review -> accepted (flag) -> applied as REVIEWED evidence, audited at each step", async () => {
    const w = world();
    expect((await run(w, { action: "apply_correction", correctionId: 10, sourceId: 100, note: "too early" })).status).toBe(409);
    expect((await run(w, { action: "review_correction", correctionId: 10, to: "accepted", note: "skip the review" })).status).toBe(409);
    expect((await run(w, { action: "review_correction", correctionId: 10, to: "under_review" })).body).toMatchObject({ outcome: "done", flagOpened: false });
    const accepted = await run(w, { action: "review_correction", correctionId: 10, to: "accepted", note: "The official news page confirms the new date" });
    expect(accepted.body).toMatchObject({ outcome: "done", flagOpened: true });
    expect([...w.flags.values()].filter((f) => f.state === "open")).toHaveLength(1);
    expect(w.evidence).toHaveLength(0);

    const applied = await run(w, { action: "apply_correction", correctionId: 10, sourceId: 100, note: "Stated under Key dates on the official page" });
    expect(applied.body).toMatchObject({ ok: true, outcome: "done", evidenceId: 1 });
    expect(w.evidence).toEqual([{ id: 1, cycle: "cycle:a-1", fact: "deadline", review: "reviewed", source: 100 }]);
    expect([...w.flags.values()].filter((f) => f.state === "open")).toHaveLength(0);

    const repeat = await run(w, { action: "apply_correction", correctionId: 10, sourceId: 100, note: "again" });
    expect(repeat.body).toMatchObject({ outcome: "already", evidenceId: 1 });
    expect(w.evidence).toHaveLength(1);
    expect(w.audit.map((a) => a.action)).toEqual(["state:under_review", "state:accepted", "applied"]);
    expect(new Set(w.audit.map((a) => a.actor))).toEqual(new Set([`admin:${ADMIN}`]));
  });

  test("evidence must be an official source of the correction's own listing (IDOR and tier checks)", async () => {
    const w = world();
    await run(w, { action: "review_correction", correctionId: 10, to: "under_review" });
    await run(w, { action: "review_correction", correctionId: 10, to: "accepted", note: "Confirmed" });
    expect((await run(w, { action: "apply_correction", correctionId: 10, sourceId: 200, note: "other listing's source" })).status).toBe(422);
    expect((await run(w, { action: "apply_correction", correctionId: 10, sourceId: 101, note: "community blog" })).status).toBe(422);
    expect((await run(w, { action: "apply_correction", correctionId: 10, sourceId: 4040, note: "no such source" })).status).toBe(404);
    expect(w.evidence).toHaveLength(0);
  });

  test("rejecting leaves everything as it was and cannot be undone", async () => {
    const w = world();
    expect((await run(w, { action: "review_correction", correctionId: 11, to: "rejected" })).status).toBe(400);
    expect((await run(w, { action: "review_correction", correctionId: 11, to: "rejected", note: "The official page says otherwise" })).body).toMatchObject({ outcome: "done" });
    expect(w.flags.size).toBe(0);
    expect(w.evidence).toHaveLength(0);
    expect((await run(w, { action: "review_correction", correctionId: 11, to: "under_review" })).status).toBe(409);
    expect((await run(w, { action: "review_correction", correctionId: 11, to: "rejected", note: "again" })).body).toMatchObject({ outcome: "already" });
    expect(w.audit.filter((a) => a.action === "state:rejected")).toHaveLength(1);
  });

  test("a correction that names no listing can be accepted but never applied", async () => {
    const w = world();
    await run(w, { action: "review_correction", correctionId: 11, to: "under_review" });
    expect((await run(w, { action: "review_correction", correctionId: 11, to: "accepted", note: "Name is right" })).body).toMatchObject({ flagOpened: false });
    expect((await run(w, { action: "apply_correction", correctionId: 11, sourceId: 100, note: "no listing to attach evidence to" })).status).toBe(422);
  });

  test("an unknown correction is a 404", async () => {
    expect((await run(world(), { action: "review_correction", correctionId: 77, to: "under_review" })).status).toBe(404);
  });
});

test.describe("sources console actions: ownership and error handling", () => {
  test("owner needs a verified domain; other relations do not; repeating changes nothing", async () => {
    const w = world();
    expect((await run(w, { action: "set_ownership", sourceId: 200, providerId: "provider:acme", relation: "owner", basis: "official host" })).body).toMatchObject({ error: "owner_needs_verified_domain" });
    expect((await run(w, { action: "set_ownership", sourceId: 200, providerId: "provider:acme", relation: "aggregator", basis: "republishes the call" })).body).toMatchObject({ outcome: "done" });
    expect((await run(w, { action: "set_ownership", sourceId: 200, providerId: "provider:acme", relation: "aggregator", basis: "republishes the call" })).body).toMatchObject({ outcome: "already" });
    expect((await run(w, { action: "set_ownership", sourceId: 100, providerId: "provider:acme", relation: "owner", basis: "host is under the verified domain" })).body).toMatchObject({ outcome: "done" });
    expect((await run(w, { action: "set_ownership", sourceId: 31337, providerId: "provider:acme", relation: "delegated", basis: "x y z" })).status).toBe(404);
  });

  test("database error text never reaches the client", async () => {
    const w = world();
    w.flags.set(1, { state: "open", cycle: "cycle:a-1", fact: "deadline", reason: "r" });
    w.store.rpc = async () => { throw new Error('relation "private.secret_table" does not exist at db.internal:5432'); };
    const r = await run(w, { action: "clear_flag", flagId: 1, note: "reviewed" });
    expect(r.status).toBe(503);
    expect(JSON.stringify(r.body)).not.toMatch(/secret|internal|5432/);
  });
});
