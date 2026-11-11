import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { defaultDeps, processAmbassadorNotifications, type Deps } from "../../src/lib/partners/notifications";
import { ALL_PARTNERS_RPC, guardRpc, type Rpc } from "../../src/lib/partners/rpc";
import type { SendResult } from "../../src/lib/notify";

/**
 * End to end against a REAL Postgres that has all migrations applied (scripts/rehearse-migrations.sh builds it):
 * the real SQL (triggers, outbox, transition, program profile) and the real worker/templates, with ONLY the outbound email call faked.
 * Skipped unless PG_INTEGRATION=1.   PG_INTEGRATION=1 PGHOST=/tmp PGPORT=5544 PGUSER=postgres REHEARSAL_DB=rehearsal npx playwright test --project=unit ambassador-flow
 */
test.skip(process.env.PG_INTEGRATION !== "1", "needs the rehearsal database (PG_INTEGRATION=1)");
test.describe.configure({ mode: "serial" });

const DB = process.env.REHEARSAL_DB || "rehearsal";
const psql = (sql: string) => execFileSync("psql", ["-h", process.env.PGHOST || "/tmp", "-p", process.env.PGPORT || "5544", "-U", process.env.PGUSER || "postgres", "-d", DB, "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const lit = (v: unknown): string => (v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : typeof v === "object" ? `${quote(JSON.stringify(v))}::jsonb` : quote(String(v)));
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Same contract as the service-role RPC door: a function name and named args. Business errors come back as the message, like PostgREST. */
const rpc: Rpc = async (fn, args) => {
  const named = Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(", ");
  const sql = fn === "ambassador_notification_claim" ? `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.${fn}(${named}) t` : `select coalesce(to_jsonb(public.${fn}(${named})), 'null'::jsonb)`;
  try {
    return { data: JSON.parse(psql(sql)), error: null };
  } catch (e) {
    const msg = String((e as { stderr?: string }).stderr ?? e);
    return { data: null, error: { message: /partners:[a-z_]+/.exec(msg)?.[0] ?? msg.slice(0, 200) } };
  }
};

const sent: Array<{ to: string; subject: string; from: string; html: string; text: string }> = [];
let failNext = 0;
async function deps(): Promise<Deps> {
  // real wiring (admin_detail, program profile, alert, invite mirror) over the real SQL, behind the production RPC allow-list
  const base = await defaultDeps(guardRpc(rpc, ALL_PARTNERS_RPC));
  return {
    ...base,
    ownerEmail: () => "owner@example.test",
    send: async (m): Promise<SendResult> => {
      if (failNext > 0) { failNext--; return { ok: false, provider: "resend", messageId: null, error: "http_503", retryable: true }; }
      sent.push({ to: m.to, subject: m.subject, from: m.from, html: m.html, text: m.text });
      return { ok: true, provider: "resend", messageId: `msg_${sent.length}`, error: null, retryable: false };
    },
  };
}

const uid = psql("select gen_random_uuid()");
const email = `flow-${uid.slice(0, 8)}@example.test`;
let applicationId = "";

test.beforeAll(() => {
  process.env.SUPABASE_SECRET_KEY ||= "x";
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= "http://localhost";
  psql(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values (${quote(uid)}, ${quote(email)}, now(), '{"full_name":"Flow Tester"}'::jsonb)`);
  psql("insert into public.ambassador_campaigns (slug, name, status, created_by) values ('flow-campaign','Flow campaign','live','flow@example.test') on conflict (slug) do nothing");
});

test("application -> durable obligations -> owner and applicant emails; a repeat run sends nothing", async () => {
  const r = JSON.parse(psql(`select public.ambassador_apply_v3(${quote(uid)}, 'Flow Tester', ${quote(email)}, 'University of Lagos', 'NG', 'Student leader', 'Computer Science', 'https://example.test/me', 'WhatsApp', '500', 'I run the careers club and host weekly sessions.', 'I want my peers to find credible opportunities.', 'Two campus sessions and one broadcast to faculty groups.', 'friend', '{}'::jsonb)`));
  applicationId = r.ambassadorId;
  expect(r).toMatchObject({ status: "applied", created: true });
  expect(psql(`select count(*) from public.ambassador_notifications where ambassador_id = ${quote(applicationId)}`)).toBe("2");

  const report = await processAmbassadorNotifications({ ambassadorId: applicationId }, await deps());
  expect(report).toMatchObject({ claimed: 2, sent: 2 });
  const owner = sent.find((m) => m.to === "owner@example.test")!;
  expect(owner.subject).toBe("New Providia Ambassador Application — Flow Tester");
  for (const needle of ["Flow Tester", email, "University of Lagos", "Student leader", "WhatsApp", "careers club", applicationId, "Review Application"]) expect(owner.html, needle).toContain(needle);
  expect(owner.html).toContain(`/admin/people/ambassadors/${applicationId}?review=1`);
  expect(sent.find((m) => m.to === email)!.subject).toBe("We received your Providia Ambassador application");

  expect(await processAmbassadorNotifications({ ambassadorId: applicationId }, await deps())).toMatchObject({ claimed: 0 });
  expect(sent).toHaveLength(2);
  expect(psql(`select string_agg(status || ':' || provider || ':' || (provider_message_id is not null)::text, ',' order by seq) from public.ambassador_notifications where ambassador_id = ${quote(applicationId)}`)).toBe("sent:resend:true,sent:resend:true");
});

test("approval: both mails owed, provider failure retries, owner confirmation tells the truth, double approval is refused", async () => {
  const before = sent.length;
  const t = JSON.parse(psql(`select public.ambassador_transition(${quote(applicationId)}, 'approved', 'owner@example.test', 'strong plan')`));
  expect(t).toMatchObject({ status: "approved", userId: uid });
  expect(t.provisioning.provisioned).toBe(true);
  expect(Number(t.provisioning.missionsAssigned)).toBeGreaterThan(0);

  // double approval, with and without waiting: refused and nothing extra queued
  expect((await rpc("ambassador_transition", { p_id: applicationId, p_to: "approved", p_actor: "owner@example.test", p_note: null })).error?.message).toBe("partners:bad_transition");
  expect(psql(`select count(*) from public.ambassador_notifications where ambassador_id = ${quote(applicationId)} and event_type like 'application_approved%'`)).toBe("2");

  // the provider is down for the first send
  failNext = 1;
  const first = await processAmbassadorNotifications({ ambassadorId: applicationId }, await deps());
  expect(first).toMatchObject({ retryScheduled: 1, deferred: 1, sent: 0 });
  expect(sent).toHaveLength(before);
  expect(psql(`select status || ':' || attempt_count || ':' || last_error || ':' || (next_attempt_at > now())::text from public.ambassador_notifications where idempotency_key = 'approved:' || ${quote(applicationId)}`)).toBe("retry_scheduled:1:http_503:true");
  psql(`update public.ambassador_notifications set next_attempt_at = now() - interval '1 second' where ambassador_id = ${quote(applicationId)} and status = 'retry_scheduled'`);

  const second = await processAmbassadorNotifications({ ambassadorId: applicationId }, await deps());
  expect(second).toMatchObject({ sent: 2 });
  const welcome = sent.find((m) => m.subject.startsWith("You're Approved!"))!;
  expect(welcome.to).toBe(email);
  expect(welcome.html).toContain("Activate My Ambassador Workspace");
  expect(welcome.html).toContain("Starter"); // level comes from ambassador_program_profile, not from a constant in the template
  expect(welcome.html).toContain("University of Lagos");
  expect(welcome.html).not.toMatch(/mission is waiting: <strong><\/strong>/);
  const confirm = sent.find((m) => m.subject.startsWith("Ambassador approved"))!;
  expect(confirm.to).toBe("owner@example.test");
  expect(confirm.html).toContain("Accepted by the email provider");
  expect(confirm.html).toContain("Workspace ready: account, permissions, mission and referral link all verified");
  expect(psql(`select count(*) from public.ambassador_approval_invites where ambassador_id = ${quote(applicationId)} and status = 'sent'`)).toBe("1");
});

test("the ambassador activates: workspace link exists and is the canonical /join link; paused users cannot create links", async () => {
  const a = JSON.parse(psql(`select public.ambassador_transition(${quote(applicationId)}, 'active', 'self', null)`));
  expect(a.referral.code).toMatch(/^[a-z0-9]{10}$/);
  expect(psql(`select count(*) from public.referral_links where ambassador_id = ${quote(applicationId)} and owner_id = ${quote(uid)}`)).toBe("1");
  psql(`select public.ambassador_transition(${quote(applicationId)}, 'paused', 'owner@example.test', 'term break')`);
  expect((await rpc("ambassador_link_create", { p_user: uid, p_campaign: "flow-campaign", p_channel: "campus" })).error?.message).toBe("partners:not_active_ambassador");
});

test("rejection needs a reason, emails the applicant with it, and is final; information request round trip", async () => {
  const u2 = psql("select gen_random_uuid()");
  const e2 = `flow2-${u2.slice(0, 8)}@example.test`;
  psql(`insert into auth.users (id, email, email_confirmed_at) values (${quote(u2)}, ${quote(e2)}, now())`);
  const id2 = JSON.parse(psql(`select public.ambassador_apply_v3(${quote(u2)}, 'Second Applicant', ${quote(e2)}, 'University of Ibadan', 'NG', 'Student', '', '', 'Instagram', '', 'I post study tips for my department.', 'I want to help new students find funding.', 'Share scholarship alerts in two department groups.', '', '{}'::jsonb)`)).ambassadorId as string;
  await processAmbassadorNotifications({ ambassadorId: id2 }, await deps());

  const ask = await rpc("ambassador_info_request_create", { p_id: id2, p_message: "Please link your department group page.", p_actor: "owner@example.test" });
  expect(ask.error).toBeNull();
  const requestId = (ask.data as { requestId: string }).requestId;
  await processAmbassadorNotifications({ ambassadorId: id2 }, await deps());
  const q = sent.find((m) => m.to === e2 && m.subject.startsWith("A quick question"))!;
  expect(q.html).toContain("Please link your department group page.");
  expect(q.html).toContain(`info=${requestId}`);
  expect((await rpc("ambassador_info_respond", { p_user: uid, p_request: requestId, p_response: "someone else answering this" })).error?.message).toBe("partners:not_found");
  expect((await rpc("ambassador_info_respond", { p_user: u2, p_request: requestId, p_response: "Here is the group page link: https://example.test/g" })).error).toBeNull();
  await processAmbassadorNotifications({ ambassadorId: id2 }, await deps());
  expect(sent.some((m) => m.to === "owner@example.test" && m.subject.startsWith("Applicant replied — Second Applicant"))).toBe(true);

  expect((await rpc("ambassador_transition", { p_id: id2, p_to: "rejected", p_actor: "owner@example.test", p_note: "" })).error?.message).toBe("partners:reason_required");
  expect((await rpc("ambassador_transition", { p_id: id2, p_to: "rejected", p_actor: "owner@example.test", p_note: "We are only taking final-year students this term." })).error).toBeNull();
  await processAmbassadorNotifications({ ambassadorId: id2 }, await deps());
  const rej = sent.find((m) => m.to === e2 && m.subject === "Your Providia Ambassador application")!;
  expect(rej.html).toContain("only taking final-year students");
  expect((await rpc("ambassador_transition", { p_id: id2, p_to: "approved", p_actor: "owner@example.test", p_note: null })).error?.message).toBe("partners:bad_transition");
});

test("a permanently failing provider ends in permanently_failed, a durable admin alert, and a working resend", async () => {
  const u3 = psql("select gen_random_uuid()");
  const e3 = `flow3-${u3.slice(0, 8)}@example.test`;
  psql(`insert into auth.users (id, email, email_confirmed_at) values (${quote(u3)}, ${quote(e3)}, now())`);
  const id3 = JSON.parse(psql(`select public.ambassador_apply_v3(${quote(u3)}, 'Third Applicant', ${quote(e3)}, 'University of Abuja', 'NG', 'Student', '', '', 'TikTok', '', 'I create short videos about scholarships.', 'I want to reach more students with real information.', 'Publish three videos using approved assets.', '', '{}'::jsonb)`)).ambassadorId as string;
  failNext = 100;
  for (let i = 0; i < 7; i++) {
    psql(`update public.ambassador_notifications set next_attempt_at = now() - interval '1 second' where ambassador_id = ${quote(id3)} and status = 'retry_scheduled'`);
    await processAmbassadorNotifications({ ambassadorId: id3 }, await deps());
  }
  failNext = 0;
  expect(psql(`select string_agg(distinct status, ',') from public.ambassador_notifications where ambassador_id = ${quote(id3)}`)).toBe("permanently_failed");
  expect(psql(`select count(*) from public.admin_actions where kind = 'ambassador_email_failed' and deep_link = '/admin/people/ambassadors/' || ${quote(id3)}`)).toBe("2");
  const ids = psql(`select id from public.ambassador_notifications where ambassador_id = ${quote(id3)} order by seq`).split("\n");
  expect((await rpc("ambassador_notification_resend", { p_id: ids[0], p_actor: "owner@example.test" })).error).toBeNull();
  const before = sent.length;
  await processAmbassadorNotifications({ ambassadorId: id3 }, await deps());
  expect(sent.length).toBe(before + 1);
  expect(psql(`select status from public.ambassador_notifications where id = ${quote(ids[0])}`)).toBe("sent");
});

test("program updates end to end: first mission, mission verified, rank, commission and payout reach the ambassador with real data; opt-out is honoured", async () => {
  // a fresh approved + activated ambassador with a live campaign and a manual mission
  const u4 = psql("select gen_random_uuid()");
  const e4 = `flow4-${u4.slice(0, 8)}@example.test`;
  const payer = psql("select gen_random_uuid()");
  psql(`insert into auth.users (id, email, email_confirmed_at) values (${quote(u4)}, ${quote(e4)}, now()), (${quote(payer)}, ${quote(`payer-${payer.slice(0, 8)}@example.test`)}, now())`);
  const id4 = JSON.parse(psql(`select public.ambassador_apply_v3(${quote(u4)}, 'Fourth Ambassador', ${quote(e4)}, 'University of Benin', 'NG', 'Student leader', '', '', 'WhatsApp', '', 'I run a student community of two hundred members.', 'I want to help students find funding.', 'Run two sessions and share tracked links.', '', '{}'::jsonb)`)).ambassadorId as string;
  const approved = JSON.parse(psql(`select public.ambassador_transition(${quote(id4)}, 'approved', 'owner@example.test', null)`));
  expect(approved.provisioning).toMatchObject({ ready: true, provisioned: true });
  psql(`select public.ambassador_transition(${quote(id4)}, 'active', 'self', null)`);
  await processAmbassadorNotifications({ ambassadorId: id4 }, await deps());   // welcome + owner mails; first-mission mail is not due yet
  expect(sent.some((m) => m.to === e4 && m.subject.startsWith("Your first Providia mission"))).toBe(false);

  // FIRST MISSION: due after 24h
  psql(`update public.ambassador_notifications set next_attempt_at = now() - interval '1 minute' where ambassador_id = ${quote(id4)} and event_type = 'first_mission_assigned'`);
  await processAmbassadorNotifications({ ambassadorId: id4 }, await deps());
  const first = sent.find((m) => m.to === e4 && m.subject.startsWith("Your first Providia mission"))!;
  expect(first.html).toContain("Open my missions");

  // MISSION VERIFIED by a person, with the real mission name from the template
  const tpl = JSON.parse(psql(`select public.ambassador_mission_template_upsert('flow-workshop', 'Run a flow workshop', 'Host a scholarship workshop for students.', 'Run one session and share the headcount.', 'manual_evidence', 1, 25, 'active', '{}'::jsonb, 'owner@example.test')`)).templateId as string;
  const mid = JSON.parse(psql(`select public.ambassador_mission_assign(${quote(id4)}, ${quote(tpl)}, null, null, 'owner@example.test')`)).missionId as string;
  psql(`select public.ambassador_mission_submit(${quote(u4)}, ${quote(mid)}, '{"note":"Ran it for 40 students"}'::jsonb)`);
  psql(`select public.ambassador_mission_review(${quote(mid)}, 'verified', 'owner@example.test', 'good')`);
  // RANK: pin the level (real thresholds need real activations) and let the level check owe the email once
  psql(`update public.ambassadors set level_override = 'operator' where id = ${quote(id4)}`);
  expect(psql(`select public.ambassador_level_sweep()`)).toBe("1");
  expect(psql(`select public.ambassador_level_sweep()`)).toBe("0");

  // COMMISSION EARNED then APPROVED, PAYOUT REQUESTED / DECIDED / PAID with a real-looking transfer reference
  psql(`insert into public.payments (user_id, reference, amount_kobo, status, paid_at) values (${quote(payer)}, ${quote(`pv_flow_${payer.slice(0, 6)}`)}, 550000, 'success', now())`);
  psql(`insert into public.ambassador_commission_policies (version, status, direct_rate_bps, approved_by, approved_at, approval_reference, effective_from) values ('flow-p1', 'approved', 1000, 'owner@example.test', now(), 'sign-off 777777', now() - interval '1 day') on conflict do nothing`);
  psql(`insert into public.commission_ledger (partner_kind, partner_id, payment_reference, base_minor, currency, rate_bps, amount_minor, policy_version) values ('ambassador', ${quote(id4)}, ${quote(`pv_flow_${payer.slice(0, 6)}`)}, 550000, 'NGN', 1000, 55000, 'flow-p1')`);
  const ledger = psql(`select max(id) from public.commission_ledger where partner_id = ${quote(id4)}`);
  psql(`select public.ambassador_commission_approve(array[${ledger}]::bigint[], 'owner@example.test')`);
  const payout = JSON.parse(psql(`select public.ambassador_payout_request(${quote(u4)}, 'NGN')`)).payoutId as string;
  psql(`select public.ambassador_payout_decide(${quote(payout)}, 'approve', 'owner@example.test', null)`);
  psql(`select public.ambassador_payout_mark_paid(${quote(payout)}, 'TRF/FLOW/000777', 'owner@example.test')`);
  psql(`update public.ambassador_notifications set next_attempt_at = now() - interval '1 minute' where ambassador_id = ${quote(id4)}`);

  const before = sent.length;
  const rep = await processAmbassadorNotifications({ ambassadorId: id4, limit: 50 }, await deps());
  expect(rep.sent).toBe(sent.length - before);
  const mails = sent.slice(before).filter((m) => m.to === e4).map((m) => m.subject);
  expect(mails).toEqual(expect.arrayContaining([
    "Mission verified: Run a flow workshop",
    "You've reached Operator on the Providia Ambassador programme",
    expect.stringMatching(/^A commission of .*550.* was recorded$/),
    expect.stringMatching(/^Your Providia payout of .*550.* was processed$/),
  ]));
  const payoutMail = sent.slice(before).find((m) => m.subject.startsWith("Your Providia payout"))!;
  expect(payoutMail.html).toContain("TRF/FLOW/000777");
  expect(psql(`select count(*) from public.ambassador_notifications where ambassador_id = ${quote(id4)} and status not in ('sent')`)).toBe("0");

  // the same causes again create nothing new (idempotent), and an opt-out silences updates but never the payout
  expect(psql(`select count(*) from public.ambassador_notifications where ambassador_id = ${quote(id4)} and event_type in ('payout_processed', 'rank_advanced', 'mission_verified', 'commission_earned', 'first_mission_assigned')`)).toBe("5");
  psql(`insert into public.email_optouts (user_id, kind) values (${quote(u4)}, 'digest')`);
  psql(`insert into public.payments (user_id, reference, amount_kobo, status, paid_at) values (${quote(payer)}, ${quote(`pv_flow2_${payer.slice(0, 6)}`)}, 550000, 'success', now())`);
  psql(`insert into public.commission_ledger (partner_kind, partner_id, payment_reference, base_minor, currency, rate_bps, amount_minor, policy_version) values ('ambassador', ${quote(id4)}, ${quote(`pv_flow2_${payer.slice(0, 6)}`)}, 550000, 'NGN', 1000, 55000, 'flow-p1')`);
  const r2 = await processAmbassadorNotifications({ ambassadorId: id4 }, await deps());
  expect(r2).toMatchObject({ suppressed: 1, sent: 0 });
  expect(psql(`select last_error from public.ambassador_notifications where ambassador_id = ${quote(id4)} and status = 'suppressed'`)).toBe("recipient_opted_out");
});
