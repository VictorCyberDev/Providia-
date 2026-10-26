import { expect, test } from "@playwright/test";
import { contentHash } from "../../src/domain/partners/outreach";
import { dispatchOutreach, type Mailer } from "../../src/lib/partners/outreach";
import { ALL_PARTNERS_RPC, type Rpc } from "../../src/lib/partners/rpc";

/**
 * Security review PUB-01 at the handler level: two dispatches of the same approved message, started together, email the partner once.
 * The fake database implements the SAME contract as migration 0110 (exclusive claim, release on a definite refusal, mark only from 'planned' with a
 * live claim). The SQL itself is proven in tests/sql/security-public-outreach.sql and, with real parallel sessions, tests/sql/security-public-concurrency.sh.
 */
const SUBJECT = "A free feed of verified opportunities";
const BODY = "Hello. Here is a free, embeddable feed.";
const HASH = contentHash(SUBJECT, BODY);
const LIVE = { PARTNER_OUTREACH_SEND: "1" };

function db() {
  let status: "planned" | "sent" = "planned";
  let claim: { live: boolean } | null = null;
  const log: string[] = [];
  const preflight = () => (status === "planned" ? { ok: true, to: "partnerships@pa.org", channel: "email", subject: SUBJECT, body: BODY, contentHash: HASH } : { ok: false, reason: "not_planned" });
  const rpc: Rpc = async (fn, args) => {
    log.push(fn);
    // every call yields to the event loop, so concurrent dispatches really interleave
    await new Promise((r) => setTimeout(r, 1));
    switch (fn) {
      case "partners_send_preflight":
        return { data: preflight(), error: null };
      case "partners_claim_send": {
        const pre = preflight();
        if (!pre.ok) return { data: pre, error: null };
        if (claim && claim.live) return { data: { ok: false, reason: "send_in_flight" }, error: null };
        claim = { live: true };
        return { data: pre, error: null };
      }
      case "partners_release_send_claim": {
        if (claim?.live && status === "planned") { claim.live = false; return { data: true, error: null }; }
        return { data: false, error: null };
      }
      case "partners_mark_dispatched": {
        if (status !== "planned") return { data: null, error: { message: "partners:bad_transition" } };
        if (args.p_mode === "email" && !claim?.live) return { data: null, error: { message: "partners:no_send_claim" } };
        status = "sent";
        return { data: { status: "sent", sent: true }, error: null };
      }
    }
    return { data: null, error: { message: `unexpected ${fn}` } };
  };
  return { rpc, log, get status() { return status; } };
}

test.describe("PUB-01: partner outreach is emailed once", () => {
  test("two concurrent dispatches send exactly one email; the other is refused as in flight", async () => {
    const d = db();
    let sent = 0;
    const mailer: Mailer = async () => { sent++; await new Promise((r) => setTimeout(r, 10)); return true; };
    const results = await Promise.all([1, 2].map((i) => dispatchOutreach(d.rpc, { id: "o", mode: "email", actor: `admin-${i}@providia.test`, mailer, env: LIVE })));
    expect(sent).toBe(1);
    expect(results.filter((r) => r.mode === "email" && r.sent)).toHaveLength(1);
    expect(results.filter((r) => r.mode === "refused")).toHaveLength(1);
    expect(d.status).toBe("sent");
  });

  test("a burst of 10 simultaneous dispatches still sends once", async () => {
    const d = db();
    let sent = 0;
    const mailer: Mailer = async () => { sent++; return true; };
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => dispatchOutreach(d.rpc, { id: "o", mode: "email", actor: `a${i}@providia.test`, mailer, env: LIVE })));
    expect(sent).toBe(1);
    expect(results.filter((r) => r.sent)).toHaveLength(1);
  });

  test("a repeat after a successful send is refused and sends nothing", async () => {
    const d = db();
    let sent = 0;
    const mailer: Mailer = async () => (sent++, true);
    await dispatchOutreach(d.rpc, { id: "o", mode: "email", actor: "a@b.c", mailer, env: LIVE });
    const again = await dispatchOutreach(d.rpc, { id: "o", mode: "email", actor: "a@b.c", mailer, env: LIVE });
    expect(sent).toBe(1);
    expect(again).toMatchObject({ mode: "refused", sent: false, reason: "not_planned" });
  });

  test("a provider refusal releases the claim, so a deliberate retry can send; it is still only one email in the end", async () => {
    const d = db();
    let sent = 0;
    const flaky: Mailer = async () => (sent++ === 0 ? false : true);
    const first = await dispatchOutreach(d.rpc, { id: "o", mode: "email", actor: "a@b.c", mailer: flaky, env: LIVE });
    expect(first).toEqual({ mode: "failed", sent: false, reason: "mailer_failed" });
    expect(d.status).toBe("planned");
    const second = await dispatchOutreach(d.rpc, { id: "o", mode: "email", actor: "a@b.c", mailer: flaky, env: LIVE });
    expect(second).toEqual({ mode: "email", sent: true });
    expect(d.status).toBe("sent");
  });

  test("a mailer that throws leaves the outcome unknown: the claim is kept and nothing is ever sent automatically a second time", async () => {
    const d = db();
    let sent = 0;
    const boom: Mailer = async () => { sent++; throw new Error("socket hang up after the request was written"); };
    const first = await dispatchOutreach(d.rpc, { id: "o", mode: "email", actor: "a@b.c", mailer: boom, env: LIVE });
    expect(first).toEqual({ mode: "failed", sent: false, reason: "mailer_outcome_unknown" });
    const second = await dispatchOutreach(d.rpc, { id: "o", mode: "email", actor: "a@b.c", mailer: async () => (sent++, true), env: LIVE });
    expect(second).toMatchObject({ mode: "refused", reason: "send_in_flight" });
    expect(sent).toBe(1);
    expect(d.log).not.toContain("partners_release_send_claim");
  });

  test("dry run and export never claim; the claim functions are on the partners allowlist", async () => {
    const d = db();
    await dispatchOutreach(d.rpc, { id: "o", mode: "dry_run", actor: "a@b.c" });
    await dispatchOutreach(d.rpc, { id: "o", mode: "export", actor: "a@b.c" });
    expect(d.log).not.toContain("partners_claim_send");
    expect(ALL_PARTNERS_RPC).toContain("partners_claim_send");
    expect(ALL_PARTNERS_RPC).toContain("partners_release_send_claim");
  });

  test("a body that changed between the pre-flight and the claim is not sent and the claim is released", async () => {
    const rpc: Rpc = async (fn) => {
      if (fn === "partners_send_preflight") return { data: { ok: true, to: "p@pa.org", channel: "email", subject: SUBJECT, body: BODY, contentHash: HASH }, error: null };
      if (fn === "partners_claim_send") return { data: { ok: true, to: "p@pa.org", channel: "email", subject: SUBJECT, body: BODY + " (edited)", contentHash: HASH }, error: null };
      if (fn === "partners_release_send_claim") return { data: true, error: null };
      return { data: null, error: { message: `unexpected ${fn}` } };
    };
    let sent = 0;
    expect(await dispatchOutreach(rpc, { id: "o", mode: "email", actor: "a@b.c", mailer: async () => (sent++, true), env: LIVE })).toEqual({ mode: "refused", sent: false, reason: "content_changed" });
    expect(sent).toBe(0);
  });
});
