import { expect, test } from "@playwright/test";
import { createHmac } from "node:crypto";
import { NOTIFICATION_EVENTS, SUPPRESSIBLE_EVENTS, applicationReference, backoffSeconds, decisionVerdict, money, render, reviewUrl, type MailContext, type NotificationEvent } from "../../src/domain/partners/notifications";
import { processAmbassadorNotifications, type ClaimedRow, type Deps } from "../../src/lib/partners/notifications";
import { bearerOk, parseBrevo, parseResend, verifySvix } from "../../src/lib/partners/email-webhook";
import { corsHeaders } from "../../src/lib/partners/cors";
import { ambassadorCommissionDecision, policyInForce, type CommissionPolicy } from "../../src/domain/commercial/ambassador-policy";
import type { SendResult } from "../../src/lib/notify";
const EVENT_TYPES: readonly NotificationEvent[] = NOTIFICATION_EVENTS;

const ID = "5b3db507-46ce-4123-a30b-acdbb17c84a9";
const base = (over: Partial<MailContext["application"]> = {}): Omit<MailContext, "payload"> => ({
  siteUrl: "https://providia.app",
  workspaceUrl: "https://providia.app/partners/ambassador",
  supportEmail: "hello@providia.app",
  application: {
    id: ID, name: "Ada Okafor", email: "ada@example.test", institution: "University of Lagos", country: "NG", role: "Student leader", program: "Computer Science",
    profileUrl: "https://instagram.com/ada", primaryChannel: "WhatsApp", audienceSize: "1,200", experience: "I lead the careers club and run weekly sessions for 200 students.",
    motivation: "I want students at my school to find credible opportunities.", first30Days: "Two workshops, one WhatsApp broadcast to the faculty groups, one mission.",
    status: "applied", appliedAt: "2026-11-10T10:00:00Z", decidedAt: null, ...over,
  },
});
const ctx = (payload: Record<string, unknown> = {}, over: Partial<MailContext> = {}): MailContext => ({ ...base(), payload, ...over });

test.describe("ambassador notifications: retry policy", () => {
  test("exponential, capped at 6 hours, jittered within +/-20%, never below 30s", () => {
    const mid = () => 0.5; // no jitter
    expect([1, 2, 3, 4, 5].map((n) => backoffSeconds(n, mid))).toEqual([60, 120, 240, 480, 960]);
    expect(backoffSeconds(30, mid)).toBe(6 * 3600);
    expect(backoffSeconds(1, () => 0)).toBe(48);
    expect(backoffSeconds(1, () => 0.999)).toBeLessThanOrEqual(72);
    expect(backoffSeconds(0, () => 0)).toBeGreaterThanOrEqual(30);
  });
  test("reference is the first 8 hex characters, upper case", () => expect(applicationReference(ID)).toBe("5B3DB507"));
});

test.describe("ambassador notifications: email content", () => {
  test("owner email: the required subject, every required field, and a Review Application link into the AUTHENTICATED admin page", () => {
    const m = render("application_received_owner", ctx());
    expect(m.subject).toBe("New Providia Ambassador Application — Ada Okafor");
    for (const needle of ["Ada Okafor", "ada@example.test", "University of Lagos", "NG", "Student leader", "WhatsApp", "1,200", "careers club", "credible opportunities", "Two workshops", ID, "applied", "10 November 2026"]) {
      expect(m.html, needle).toContain(needle);
      expect(m.text, needle).toContain(needle);
    }
    expect(m.html).toContain(">Review Application<");
    const url = reviewUrl(ctx());
    expect(url).toBe(`https://providia.app/admin/people/ambassadors/${ID}?review=1&utm_source=owner_email&utm_medium=email`);
    expect(m.html).toContain(url.replace(/&/g, "&amp;"));
    // never an unrestricted approval action in a public email link: inspect every link target
    const hrefs = [...m.html.matchAll(/href="([^"]+)"/g)].map((x) => x[1]);
    expect(hrefs).toEqual([url.replace(/&/g, "&amp;")]);
    for (const h of hrefs) expect(h).not.toMatch(/approve|decision|token|action|reject/i);
  });
  test("applicant acknowledgement: subject, reference, status, status link and no invented SLA", () => {
    const m = render("application_received_applicant", ctx());
    expect(m.subject).toBe("We received your Providia Ambassador application");
    expect(m.html).toContain("Hi Ada,");
    expect(m.html).toContain("5B3DB507");
    expect(m.html).toContain("Under review");
    expect(m.html).toContain("Check my application status");
    expect(m.html + m.text).not.toMatch(/\b\d+\s*(business\s*)?(hours?|days?|weeks?)\b/i);
  });
  test("approval email: subject, activate button, level, community, first mission, resource kit, progress, rewards, support; no secrets or bearer URLs", () => {
    const m = render("application_approved_ambassador", ctx({}, { level: "Starter", firstMission: "Bring your first 3 qualified students" }));
    expect(m.subject).toBe("You're Approved! Welcome to the Providia Ambassador Network");
    for (const needle of ["Congratulations", "approved", "Starter", "University of Lagos", "Activate My Ambassador Workspace", "Bring your first 3 qualified students", "resource kit", "How progress is tracked", "Rewards and earning", "hello@providia.app"]) expect(m.html, needle).toContain(needle);
    expect(m.text).toContain("Activate My Ambassador Workspace: https://providia.app/partners/ambassador?");
    expect(m.html + m.text).not.toMatch(/password:|token=|\/dashboard\/[A-Za-z0-9_-]{20,}|you will earn|\bearn up to\b/i);
    expect(m.html).toContain("not a guaranteed income");
  });
  test("owner approval confirmation reports the REAL state of the ambassador mail and of onboarding", () => {
    const ok = render("application_approved_owner", ctx({ decidedBy: "owner@example.test", approvedAt: "2026-11-10T12:00:00Z" }, { provisioned: true, approvalMail: { status: "sent", lastError: null } }));
    expect(ok.subject).toBe("Ambassador approved — Ada Okafor");
    expect(ok.html).toContain("Accepted by the email provider");
    expect(ok.html).toContain("Workspace ready: account, permissions, mission and referral link all verified");
    const bad = render("application_approved_owner", ctx({}, { provisioned: false, approvalMail: { status: "permanently_failed", lastError: "http_422" } }));
    expect(bad.subject.startsWith("Action needed:")).toBe(true);
    expect(bad.html).toContain("FAILED permanently (http_422)");
    expect(bad.html).toContain("NOT ready");
    const pending = render("application_approved_owner", ctx({}, { provisioned: true, approvalMail: { status: "retry_scheduled", lastError: "http_503" } }));
    expect(pending.html).toContain("keeps retrying");
  });
  test("rejection: respectful, includes the reviewer's reason only when given, escapes it", () => {
    const withReason = render("application_rejected_applicant", ctx({ reason: "We only take students <b>this</b> term." }));
    expect(withReason.html).toContain("not able to offer you a place");
    expect(withReason.html).toContain("&lt;b&gt;this&lt;/b&gt;");
    expect(withReason.html).not.toContain("<b>this</b>");
    expect(render("application_rejected_applicant", ctx({ reason: "" })).html).not.toContain("A note from the review team");
  });
  test("information request: the question, an authenticated reply link carrying only the request id", () => {
    const m = render("info_requested_applicant", ctx({ requestId: "9f1c0f6e-0000-4000-8000-000000000001", message: "Please share your club page." }));
    expect(m.subject).toBe("A quick question about your Providia Ambassador application");
    expect(m.html).toContain("Please share your club page.");
    expect(m.html).toContain("info=9f1c0f6e-0000-4000-8000-000000000001");
    expect(m.html).toContain("sign in");
  });
  test("every event renders a subject, HTML and a plain-text alternative; hostile input is escaped everywhere", () => {
    const evil = base({ name: `<img src=x onerror=alert(1)>`, institution: `"><script>alert(1)</script>`, motivation: `<script>x</script>` });
    const events: NotificationEvent[] = ["application_received_owner", "application_received_applicant", "application_approved_ambassador", "application_approved_owner", "application_rejected_applicant", "info_requested_applicant", "info_response_owner"];
    for (const e of events) {
      const m = render(e, { ...evil, payload: { message: "<script>m</script>", reason: "<script>r</script>" } });
      expect(m.subject.length).toBeGreaterThan(5);
      expect(m.subject).not.toMatch(/[\r\n<>]/);
      expect(m.text.length).toBeGreaterThan(20);
      expect(m.html, e).not.toMatch(/<script|<img src=x/i);
    }
  });
});

// An in-memory outbox that applies the same rules as the SQL functions (claim/finish/defer), so the worker is tested against the contract.
function harness(opts: { optedOut?: boolean; ownerEmail?: string | undefined; send?: (n: number, to: string) => SendResult; ctx?: () => Promise<Omit<MailContext, "payload"> | null>; now?: () => number } = {}) {
  const rows: Array<ClaimedRow & { last_error?: string | null; next?: number }> = [];
  const log = { suppressed: [] as string[], sweeps: 0, sends: [] as Array<{ to: string; subject: string; from: string; text: string }>, alerts: [] as string[], mirrors: [] as string[], finishes: [] as Array<Record<string, unknown>>, defers: 0 };
  let sendN = 0;
  const add = (event: NotificationEvent, kind: "owner" | "applicant", key: string, extra: Partial<ClaimedRow> = {}) => {
    rows.push({ id: `n-${rows.length + 1}`, ambassador_id: ID, event_type: event, recipient_kind: kind, recipient_email: kind === "owner" ? null : "ada@example.test", idempotency_key: key, payload: {}, status: "pending", attempt_count: 0, max_attempts: 3, created_at: new Date(0).toISOString(), ...extra });
  };
  const rpc: Deps["rpc"] = async (fn, a) => {
    if (fn === "ambassador_notification_claim") {
      const due = rows.filter((r) => r.status === "pending" || r.status === "retry_scheduled");
      due.forEach((r) => { r.status = "processing"; r.attempt_count++; });
      return { data: due.map((r) => ({ ...r })), error: null };
    }
    const row = rows.find((r) => r.id === (a.p_id as string));
    if (fn === "ambassador_notification_finish" && row) {
      log.finishes.push(a);
      row.status = a.p_ok ? "sent" : a.p_retryable && row.attempt_count < row.max_attempts ? "retry_scheduled" : "permanently_failed";
      row.last_error = (a.p_error as string | null) ?? null;
      return { data: { status: row.status }, error: null };
    }
    if (fn === "ambassador_notification_defer" && row) { row.status = "retry_scheduled"; row.attempt_count--; log.defers++; return { data: null, error: null }; }
    if (fn === "ambassador_notification_suppress" && row) { row.status = "suppressed"; row.last_error = a.p_reason as string; log.suppressed.push(a.p_reason as string); return { data: null, error: null }; }
    if (fn === "ambassador_email_allowed") return { data: !opts.optedOut, error: null };
    if (fn === "ambassador_level_sweep") { log.sweeps++; return { data: 2, error: null }; }
    return { data: null, error: { message: `unexpected rpc ${fn}` } };
  };
  const deps: Deps = {
    rpc,
    loadContext: opts.ctx ?? (async () => base()),
    approvalMail: async () => {
      const r = rows.find((x) => x.idempotency_key === `approved:${ID}`);
      return r ? { status: r.status, lastError: r.last_error ?? null } : { status: "missing", lastError: null };
    },
    send: async (m) => {
      log.sends.push({ to: m.to, subject: m.subject, from: m.from, text: m.text });
      return (opts.send ?? (() => ({ ok: true, provider: "resend", messageId: "msg_1", error: null, retryable: false })))(++sendN, m.to);
    },
    ownerEmail: () => ("ownerEmail" in opts ? opts.ownerEmail : "owner@example.test"),
    alert: async (row, error) => { log.alerts.push(`${row.event_type}:${error}`); },
    mirrorApproval: async (row) => { log.mirrors.push(row.idempotency_key); },
    now: opts.now ?? (() => 60_000),
    random: () => 0.5,
  };
  return { rows, log, deps, add };
}
const fail503: SendResult = { ok: false, provider: "resend", messageId: null, error: "http_503", retryable: true };

test.describe("ambassador notifications: worker", () => {
  test("a new application is sent to the CONFIGURED owner address and to the applicant, from the official senders", async () => {
    const h = harness();
    h.add("application_received_owner", "owner", `app-owner:${ID}`);
    h.add("application_received_applicant", "applicant", `app-ack:${ID}`);
    const r = await processAmbassadorNotifications({}, h.deps);
    expect(r).toMatchObject({ claimed: 2, sent: 2, retryScheduled: 0, permanentlyFailed: 0 });
    expect(h.log.sends[0]).toMatchObject({ to: "owner@example.test", subject: "New Providia Ambassador Application — Ada Okafor", from: "Providia alerts <alerts@providia.app>" });
    expect(h.log.sends[1]).toMatchObject({ to: "ada@example.test", subject: "We received your Providia Ambassador application", from: "Providia <hello@providia.app>" });
    expect(h.log.finishes[0]).toMatchObject({ p_ok: true, p_provider: "resend", p_message_id: "msg_1" });
    expect(h.log.sends.every((s) => s.text.length > 20)).toBe(true);
  });
  test("provider failure schedules a retry with backoff; the next run succeeds and the row is sent exactly once", async () => {
    const h = harness({ send: (n) => (n === 1 ? fail503 : { ok: true, provider: "resend", messageId: "msg_2", error: null, retryable: false }) });
    h.add("application_received_owner", "owner", `app-owner:${ID}`);
    expect(await processAmbassadorNotifications({}, h.deps)).toMatchObject({ retryScheduled: 1, sent: 0 });
    expect(h.rows[0]).toMatchObject({ status: "retry_scheduled", attempt_count: 1 });
    expect(h.log.finishes[0]).toMatchObject({ p_ok: false, p_error: "http_503", p_retryable: true, p_retry_in_seconds: 60 });
    expect(await processAmbassadorNotifications({}, h.deps)).toMatchObject({ sent: 1 });
    expect(h.rows[0]).toMatchObject({ status: "sent", attempt_count: 2 });
    expect(await processAmbassadorNotifications({}, h.deps)).toMatchObject({ claimed: 0 });
    expect(h.log.sends).toHaveLength(2);
  });
  test("after max attempts the row is permanently failed and the owner is alerted exactly once", async () => {
    const h = harness({ send: () => fail503 });
    h.add("application_received_applicant", "applicant", `app-ack:${ID}`);
    for (let i = 0; i < 5; i++) await processAmbassadorNotifications({}, h.deps);
    expect(h.rows[0]).toMatchObject({ status: "permanently_failed", attempt_count: 3 });
    expect(h.log.alerts).toEqual(["application_received_applicant:http_503"]);
    expect(h.log.sends).toHaveLength(3);
  });
  test("a non-retryable provider answer (bad request) fails permanently on the first attempt", async () => {
    const h = harness({ send: () => ({ ok: false, provider: "brevo", messageId: null, error: "http_400", retryable: false }) });
    h.add("application_received_applicant", "applicant", `app-ack:${ID}`);
    expect(await processAmbassadorNotifications({}, h.deps)).toMatchObject({ permanentlyFailed: 1 });
    expect(h.log.alerts).toHaveLength(1);
  });
  test("missing OWNER_EMAIL is a visible, retried configuration failure, never a silent success, and never falls back to a guessed address", async () => {
    const h = harness({ ownerEmail: undefined });
    h.add("application_received_owner", "owner", `app-owner:${ID}`);
    h.add("application_received_applicant", "applicant", `app-ack:${ID}`);
    const r = await processAmbassadorNotifications({}, h.deps);
    expect(r).toMatchObject({ sent: 1, retryScheduled: 1 });
    expect(h.log.sends.map((s) => s.to)).toEqual(["ada@example.test"]);
    expect(h.rows[0]).toMatchObject({ status: "retry_scheduled", last_error: "owner_email_not_configured" });
    await processAmbassadorNotifications({}, h.deps);
    await processAmbassadorNotifications({}, h.deps);
    expect(h.rows[0].status).toBe("permanently_failed");
    expect(h.log.alerts).toContain("application_received_owner:owner_email_not_configured");
  });
  test("an application that disappeared fails permanently instead of retrying forever", async () => {
    const h = harness({ ctx: async () => null });
    h.add("application_received_owner", "owner", `app-owner:${ID}`);
    expect(await processAmbassadorNotifications({}, h.deps)).toMatchObject({ permanentlyFailed: 1 });
    expect(h.log.sends).toHaveLength(0);
  });
  test("one broken row never stops the others, and an unexpected error is recorded as a retry", async () => {
    let n = 0;
    const h = harness({ ctx: async () => { if (++n === 1) throw new Error("boom: secret-detail"); return base(); } });
    h.add("application_received_owner", "owner", `app-owner:${ID}`);
    h.add("application_received_applicant", "applicant", `app-ack:${ID}`);
    const r = await processAmbassadorNotifications({}, h.deps);
    expect(r).toMatchObject({ sent: 1, retryScheduled: 1 });
    expect(h.rows[0].last_error).toBe("worker_Error");
    expect(JSON.stringify(h.log.finishes)).not.toContain("secret-detail");
  });
  test("the owner's approval confirmation WAITS for the ambassador's approval mail, then reports its true state", async () => {
    let t = 60_000;
    const h = harness({ now: () => t, send: (_n, to) => (to === "ada@example.test" ? fail503 : { ok: true, provider: "resend", messageId: "owner_msg", error: null, retryable: false }) });
    h.add("application_approved_ambassador", "applicant", `approved:${ID}`);
    h.add("application_approved_owner", "owner", `approved-owner:${ID}`);
    const first = await processAmbassadorNotifications({}, h.deps);
    // the ambassador mail failed and is scheduled to retry: the confirmation is deferred without spending an attempt
    expect(first).toMatchObject({ retryScheduled: 1, deferred: 1, sent: 0 });
    expect(h.rows[1]).toMatchObject({ status: "retry_scheduled", attempt_count: 0 });
    expect(h.log.mirrors).toEqual([`approved:${ID}`]);
    t += 31 * 60_000; // waited long enough: report honestly that the mail is still retrying
    h.rows[0].status = "retry_scheduled";
    await processAmbassadorNotifications({}, h.deps);
    const confirm = h.log.sends.find((s) => s.to === "owner@example.test");
    expect(confirm?.subject).toContain("Ambassador approved — Ada Okafor");
    expect(h.rows[1].status).toBe("sent");
  });
  test("owner confirmation sent in the same pass when the ambassador mail succeeded", async () => {
    const h = harness();
    h.add("application_approved_ambassador", "applicant", `approved:${ID}`);
    h.add("application_approved_owner", "owner", `approved-owner:${ID}`);
    expect(await processAmbassadorNotifications({}, h.deps)).toMatchObject({ sent: 2, deferred: 0 });
    expect(h.log.sends[0].subject).toBe("You're Approved! Welcome to the Providia Ambassador Network");
  });
  test("a crashed worker's row that has used up its attempts is closed, not retried forever", async () => {
    const h = harness();
    h.add("application_received_owner", "owner", `app-owner:${ID}`, { attempt_count: 3, max_attempts: 3 });
    expect(await processAmbassadorNotifications({}, h.deps)).toMatchObject({ permanentlyFailed: 1 });
    expect(h.log.sends).toHaveLength(0);
  });
});

test.describe("email provider webhooks", () => {
  const secretRaw = Buffer.from("super-secret-signing-key-0123456789").toString("base64");
  const secret = `whsec_${secretRaw}`;
  const sign = (id: string, ts: string, body: string) => `v1,${createHmac("sha256", Buffer.from(secretRaw, "base64")).update(`${id}.${ts}.${body}`).digest("base64")}`;
  const body = JSON.stringify({ type: "email.delivered", created_at: "2026-11-10T10:00:00Z", data: { email_id: "re_abc" } });
  const now = Date.parse("2026-11-10T10:00:30Z");
  const ts = String(Math.floor(now / 1000));
  test("Svix signature: valid, wrong, replayed (stale) and missing", () => {
    expect(verifySvix({ id: "msg_1", timestamp: ts, signature: sign("msg_1", ts, body) }, body, secret, now)).toBe(true);
    expect(verifySvix({ id: "msg_1", timestamp: ts, signature: `v1,AAAA ${sign("msg_1", ts, body)}` }, body, secret, now)).toBe(true);
    expect(verifySvix({ id: "msg_1", timestamp: ts, signature: sign("msg_1", ts, body) }, body + " ", secret, now)).toBe(false);
    expect(verifySvix({ id: "msg_2", timestamp: ts, signature: sign("msg_1", ts, body) }, body, secret, now)).toBe(false);
    expect(verifySvix({ id: "msg_1", timestamp: ts, signature: sign("msg_1", ts, body) }, body, secret, now + 10 * 60_000)).toBe(false);
    expect(verifySvix({ id: null, timestamp: ts, signature: null }, body, secret, now)).toBe(false);
    expect(verifySvix({ id: "msg_1", timestamp: ts, signature: sign("msg_1", ts, body) }, body, "", now)).toBe(false);
  });
  test("bearer token needs a long secret and an exact match", () => {
    const s = "x".repeat(32);
    expect(bearerOk(`Bearer ${s}`, s)).toBe(true);
    expect(bearerOk(`Bearer ${s}y`, s)).toBe(false);
    expect(bearerOk(null, s)).toBe(false);
    expect(bearerOk("Bearer short", "short")).toBe(false);
    expect(bearerOk("Bearer anything", undefined)).toBe(false);
  });
  test("event mapping", () => {
    expect(parseResend(JSON.parse(body))).toEqual({ provider: "resend", messageId: "re_abc", state: "delivered", at: "2026-11-10T10:00:00.000Z" });
    expect(parseResend({ type: "email.bounced", data: { email_id: "re_x" } })?.state).toBe("bounced");
    expect(parseResend({ type: "email.opened", data: { email_id: "re_x" } })).toBeNull();
    expect(parseResend({ type: "email.delivered", data: {} })).toBeNull();
    expect(parseBrevo({ event: "hard_bounce", "message-id": "<202611@smtp-relay.example>" })).toMatchObject({ provider: "brevo", messageId: "202611@smtp-relay.example", state: "bounced" });
    expect(parseBrevo({ event: "delivered", "message-id": "<a@b>" })?.state).toBe("delivered");
    expect(parseBrevo({ event: "opened", "message-id": "<a@b>" })).toBeNull();
  });
});

test.describe("CORS for the standalone Ambassador site", () => {
  test("only the listed origin, only the ambassador API paths, Bearer only (no credentials header)", () => {
    const origin = "https://providia-ambassador.vercel.app";
    const h = corsHeaders("/api/partners/ambassadors", origin, [origin]);
    expect(h?.["Access-Control-Allow-Origin"]).toBe(origin);
    expect(h?.["Access-Control-Allow-Headers"]).toBe("Authorization, Content-Type");
    expect(h && "Access-Control-Allow-Credentials" in h).toBe(false);
    expect(corsHeaders("/api/partners/admin/ambassadors/abc", origin, [origin])).not.toBeNull();
    expect(corsHeaders("/api/partners/ambassadors/info", origin, [origin])).not.toBeNull();
    expect(corsHeaders("/api/admin/commissions", origin, [origin])).not.toBeNull();
    for (const p of ["campaigns", "resources", "missions", "commissions", "notifications"]) expect(corsHeaders(`/api/partners/admin/${p}`, origin, [origin]), p).not.toBeNull();
    expect(corsHeaders("/api/partners/ambassadors/earnings", origin, [origin])).not.toBeNull();
    expect(corsHeaders("/api/partners/admin/outreach", origin, [origin])).toBeNull();
    expect(corsHeaders("/api/pay/start", origin, [origin])).toBeNull();
    expect(corsHeaders("/api/admin/users/1", origin, [origin])).toBeNull();
    expect(corsHeaders("/api/partners/ambassadors", "https://evil.example", [origin])).toBeNull();
    expect(corsHeaders("/api/partners/ambassadors", null, [origin])).toBeNull();
  });
});

test.describe("ambassador commission policy", () => {
  const p = (over: Partial<CommissionPolicy> = {}): CommissionPolicy => ({ version: "v1", status: "approved", directRateBps: 1000, firstPaymentOnly: true, minLevelKey: "operator", effectiveFrom: "2026-11-01T00:00:00Z", ...over });
  test("a policy applies by effective date; drafts and retired versions never price new payments", () => {
    expect(policyInForce([], "2026-11-10T00:00:00Z")).toBeNull();
    expect(policyInForce([p({ status: "draft" })], "2026-11-10T00:00:00Z")).toBeNull();
    expect(policyInForce([p()], "2026-10-31T00:00:00Z")).toBeNull();
    expect(policyInForce([p()], "2026-11-10T00:00:00Z")?.version).toBe("v1");
    expect(policyInForce([p(), p({ version: "v2", directRateBps: 500, effectiveFrom: "2026-12-01T00:00:00Z" })], "2026-11-20T00:00:00Z")?.version).toBe("v1");
    expect(policyInForce([p(), p({ version: "v2", directRateBps: 500, effectiveFrom: "2026-12-01T00:00:00Z" })], "2026-12-02T00:00:00Z")?.version).toBe("v2");
    expect(policyInForce([p({ status: "retired" })], "2026-11-10T00:00:00Z")).toBeNull();
    expect(policyInForce([p()], "not-a-date")).toBeNull();
  });
  test("eligibility: approved policy, active ambassador, earning level, first payment only", () => {
    const ok = { policy: p(), ambassadorStatus: "active", levelRank: 3, minLevelRank: 3, earlierPaidPayments: 0 };
    expect(ambassadorCommissionDecision(ok)).toEqual({ eligible: true, rateBps: 1000, policyVersion: "v1" });
    expect(ambassadorCommissionDecision({ ...ok, policy: null })).toEqual({ eligible: false, reason: "no_approved_policy" });
    expect(ambassadorCommissionDecision({ ...ok, ambassadorStatus: "paused" })).toEqual({ eligible: false, reason: "ambassador_not_active" });
    expect(ambassadorCommissionDecision({ ...ok, levelRank: 2 })).toEqual({ eligible: false, reason: "level_below_earning_threshold" });
    expect(ambassadorCommissionDecision({ ...ok, earlierPaidPayments: 1 })).toEqual({ eligible: false, reason: "not_first_payment" });
    expect(ambassadorCommissionDecision({ ...ok, earlierPaidPayments: 4, policy: p({ firstPaymentOnly: false }) }).eligible).toBe(true);
    expect(ambassadorCommissionDecision({ ...ok, policy: p({ directRateBps: 0 }) })).toEqual({ eligible: false, reason: "zero_rate" });
  });
});

test.describe("decision completion (P1: no pass without positive evidence)", () => {
  const ok = (event: string) => ({ event, status: "sent", accepted: true });
  const checks = (over: Record<string, boolean> = {}) => ["account", "identity", "profile", "permission", "campaign", "missions", "referral_link"].map((key) => ({ key, ok: over[key] ?? true, required: true, detail: key }));
  const approved = { to: "approved", notifications: [ok("application_approved_ambassador"), { event: "application_approved_owner", status: "pending", accepted: false }], provisioning: { ready: true, checks: checks() } };

  test("approval is complete only with the ambassador mail ACCEPTED, the owner record present and every required check passing", () => {
    expect(decisionVerdict(approved)).toEqual({ complete: true, reasons: [], onboardingReady: true });
  });
  test("a MISSING notification record is never complete", () => {
    expect(decisionVerdict({ ...approved, notifications: [] })).toMatchObject({ complete: false, reasons: ["missing_notification:approval_email", "missing_notification:owner_confirmation"] });
    expect(decisionVerdict({ ...approved, notifications: [ok("application_approved_ambassador")] }).reasons).toEqual(["missing_notification:owner_confirmation"]);
    expect(decisionVerdict({ ...approved, notifications: [{ event: "application_approved_owner", status: "pending", accepted: false }] }).reasons).toEqual(["missing_notification:approval_email"]);
    expect(decisionVerdict({ to: "rejected", notifications: [] })).toMatchObject({ complete: false, reasons: ["missing_notification:decision_email"] });
  });
  test("a mail that is queued, retrying, failed or 'sent' without provider acceptance is not complete", () => {
    for (const status of ["pending", "processing", "retry_scheduled", "permanently_failed", "suppressed"]) expect(decisionVerdict({ ...approved, notifications: [{ event: "application_approved_ambassador", status, accepted: false }, approved.notifications[1]] }).reasons, status).toEqual(["notification_not_sent:approval_email"]);
    expect(decisionVerdict({ ...approved, notifications: [{ event: "application_approved_ambassador", status: "sent", accepted: false }, approved.notifications[1]] }).complete).toBe(false);
  });
  test("each failing REQUIRED provisioning check blocks completion and is named; an optional one does not", () => {
    const v = decisionVerdict({ ...approved, provisioning: { ready: false, checks: checks({ referral_link: false, campaign: false }) } });
    expect(v).toMatchObject({ complete: false, onboardingReady: false, reasons: ["provisioning_failed:campaign", "provisioning_failed:referral_link"] });
    const withOptional = decisionVerdict({ ...approved, provisioning: { ready: true, checks: [...checks(), { key: "resources", ok: false, required: false, detail: "none" }] } });
    expect(withOptional.complete).toBe(true);
  });
  test("missing provisioning evidence is a failure, and ready:true without the checks is not trusted", () => {
    expect(decisionVerdict({ ...approved, provisioning: null }).reasons).toContain("missing_provisioning_checks");
    expect(decisionVerdict({ ...approved, provisioning: { ready: true } }).reasons).toContain("missing_provisioning_checks");
    expect(decisionVerdict({ ...approved, provisioning: { ready: false, checks: checks() } }).reasons).toEqual(["provisioning_not_ready"]);
  });
  test("moves that owe no email are complete", () => {
    for (const to of ["active", "paused"]) expect(decisionVerdict({ to, notifications: [] }).complete).toBe(true);
    expect(decisionVerdict({ to: "rejected", notifications: [ok("application_rejected_applicant")] }).complete).toBe(true);
  });
});

test.describe("program update emails (first mission, mission verified, rank, commission, payout)", () => {
  const prog = (payload: Record<string, unknown>, over: Partial<MailContext> = {}): MailContext => ({ ...base(), payload, ...over });
  test("first mission: names the mission, its objective and points, links to the missions tab", () => {
    const m = render("first_mission_assigned", prog({ name: "Run a campus workshop", objective: "Host one session.", points: 40 }));
    expect(m.subject).toBe("Your first Providia mission is ready: Run a campus workshop");
    for (const n of ["Run a campus workshop", "Host one session.", "40 impact points", "Open my missions", "#missions"]) expect(m.html + m.text, n).toContain(n);
  });
  test("mission verified: says whether the platform or the team verified it", () => {
    expect(render("mission_verified", prog({ name: "Bring 3 students", points: 20, verification: "system" })).html).toContain("verified automatically from your real activity");
    expect(render("mission_verified", prog({ name: "Run a workshop", points: 40, verification: "team" })).html).toContain("verified by our team");
  });
  test("rank advancement: recognises the level without income promises", () => {
    const m = render("rank_advanced", prog({ levelName: "Operator", tagline: "Run repeatable campus growth." }));
    expect(m.subject).toBe("You've reached Operator on the Providia Ambassador programme");
    expect(m.html).toContain("not guaranteed income");
    expect(m.html + m.text).not.toMatch(/you will earn|earn up to/i);
  });
  test("commission earned: formats real minor units, says it is held and reversible, promises no payment", () => {
    const m = render("commission_earned", prog({ amountMinor: 55000, currency: "NGN", state: "held" }));
    expect(money(55000, "NGN")).toMatch(/550/);
    expect(m.subject).toContain(money(55000, "NGN"));
    expect(m.html).toContain("held until our team approves it");
    expect(m.html).toContain("reversed if the payment is refunded");
    expect(m.html + m.text).not.toMatch(/will be paid|automatically paid to you/i);
  });
  test("payout processed: amount, the REAL transfer reference and rows; asks to quote the reference if it has not arrived", () => {
    const m = render("payout_processed", prog({}, { payout: { amountMinor: 110000, currency: "NGN", transferReference: "TRF/2026/000123", paidAt: "2026-11-11T09:00:00Z", rows: 2, status: "paid" } }));
    for (const n of ["TRF/2026/000123", "covering 2 commissions", "reply to this email with the transfer reference"]) expect(m.html, n).toContain(n);
    expect(m.subject).toContain(money(110000, "NGN"));
  });
  test("every one of the twelve events renders a subject, HTML and text; hostile text is escaped", () => {
    expect(EVENT_TYPES).toHaveLength(12);
    const evil = { ...base({ name: "<b>x</b>" }), payload: { name: "<script>1</script>", objective: "<img src=x onerror=1>", levelName: "<script>2</script>", message: "<script>m</script>", reason: "<script>r</script>" } } as MailContext;
    for (const e of EVENT_TYPES) {
      const m = render(e, evil);
      expect(m.subject.length, e).toBeGreaterThan(5);
      expect(m.text.length, e).toBeGreaterThan(20);
      expect(m.html, e).not.toMatch(/<script|<img src=x|<b>x/i);
      expect(m.subject, e).not.toMatch(/[\r\n<>]/);
    }
  });
  test("only program updates are suppressible; application, decision and PAYOUT mail always goes", () => {
    expect([...SUPPRESSIBLE_EVENTS].sort()).toEqual(["commission_earned", "first_mission_assigned", "mission_verified", "rank_advanced"]);
    expect(SUPPRESSIBLE_EVENTS).not.toContain("payout_processed");
  });
});

test.describe("worker: suppression and recovery sweep", () => {
  test("an opted-out ambassador gets no program update, and the reason is recorded; payout mail ignores the opt-out", async () => {
    const h = harness({ optedOut: true, ctx: async () => ({ ...base({ status: "active" }), payout: { amountMinor: 1000, currency: "NGN", transferReference: "TRF-123456", paidAt: null, rows: 1, status: "paid" } }) });
    h.add("mission_verified", "applicant", "mission-verified:m1", { payload: { name: "X", points: 1 } });
    h.add("commission_earned", "applicant", "commission:1", { payload: { amountMinor: 100, currency: "NGN" } });
    h.add("payout_processed", "applicant", "payout:p1", { payload: { payoutId: "p1" } });
    const r = await processAmbassadorNotifications({}, h.deps);
    expect(r).toMatchObject({ suppressed: 2, sent: 1 });
    expect(h.log.suppressed).toEqual(["recipient_opted_out", "recipient_opted_out"]);
    expect(h.log.sends.map((s) => s.subject)).toEqual([expect.stringContaining("payout")]);
  });
  test("updates to someone no longer in the programme are suppressed; a first-mission mail is suppressed once the mission was started", async () => {
    const h = harness({ ctx: async () => ({ ...base({ status: "rejected" }) }) });
    h.add("rank_advanced", "applicant", "rank:1:2", { payload: { levelName: "Builder" } });
    expect(await processAmbassadorNotifications({}, h.deps)).toMatchObject({ suppressed: 1, sent: 0 });
    expect(h.log.suppressed).toEqual(["ambassador_not_in_programme"]);
    const h2 = harness({ ctx: async () => ({ ...base({ status: "active" }), missionStatus: "submitted" }) });
    h2.add("first_mission_assigned", "applicant", "first-mission:1", { payload: { name: "M" } });
    await processAmbassadorNotifications({}, h2.deps);
    expect(h2.log.suppressed).toEqual(["already_started"]);
    const h3 = harness({ ctx: async () => ({ ...base({ status: "active" }), missionStatus: "assigned" }) });
    h3.add("first_mission_assigned", "applicant", "first-mission:1", { payload: { name: "M" } });
    expect(await processAmbassadorNotifications({}, h3.deps)).toMatchObject({ sent: 1 });
  });
  test("the cron path runs the rank sweep first and reports it; the request path does not", async () => {
    const h = harness();
    expect(await processAmbassadorNotifications({ sweep: true }, h.deps)).toMatchObject({ rankAdvances: 2 });
    expect(h.log.sweeps).toBe(1);
    const h2 = harness();
    expect(await processAmbassadorNotifications({}, h2.deps)).toMatchObject({ rankAdvances: 0 });
    expect(h2.log.sweeps).toBe(0);
  });
});

test.describe("plain-text alternatives are tidy", () => {
  test("no double blank lines or stray blanks when optional fields are empty", () => {
    const sparse = { ...base({ program: "", audienceSize: "", profileUrl: "" }), payload: { message: "Please share your club page.", requestId: "r1", name: "Mission", objective: "Do the thing.", points: 5, levelName: "Builder", amountMinor: 1000, currency: "NGN", reason: "" } } as MailContext;
    for (const e of EVENT_TYPES) {
      const m = render(e, sparse);
      expect(m.text, e).not.toMatch(/\n\n\n/);
      expect(m.text, e).not.toMatch(/(^|\n)undefined|null|false/);
    }
  });
});
