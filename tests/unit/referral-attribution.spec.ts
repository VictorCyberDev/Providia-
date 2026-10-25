import { expect, test } from "@playwright/test";
import { NextRequest } from "next/server";
import { evaluateActivation, evaluateOutcomes, rewardDue, type AttributionStatus } from "../../src/domain/partners/activation";
import { attributionStatusAtSignup, networkDecision, reviewTransition } from "../../src/domain/partners/abuse";
import { attributionIntact, firstTouch, inviteUrl, isChannel, isInviteCode, normaliseCode, shareUrl, type FunnelEvent } from "../../src/domain/partners/attribution";
import { createTrackedLink, evaluateBatch, recordNetwork, registerVisit, reviewReferral, validateLinkInput } from "../../src/lib/referral/service";
import type { Rpc } from "../../src/lib/partners/rpc";
import { GET as joinRoute } from "../../src/app/join/[code]/route";

/**
 * In-memory executable model of migration 0075, driven through the REAL service layer (src/lib/referral/service.ts) and the REAL domain rules.
 * The SQL itself is exercised against a real Postgres in tests/sql/partners-referral.sql; this suite proves the layers compose and that the
 * attribution carried from the invite click reaches every later event.
 */
interface Att { referrer: string; link: string | null; moment: string; channel: string; campaign: string; status: AttributionStatus; reason?: string; network: string | null; signedUpAt: Date; confirmed: boolean }
function simDb(opts: { goal?: number; velocity?: number; cap?: number; now: () => Date }) {
  const goal = opts.goal ?? 200;
  const links = new Map<string, { id: string; owner: string; moment: string; channel: string; campaign: string }>();
  const atts = new Map<string, Att>();
  const events: FunnelEvent[] = [];
  const rewards = new Set<string>();
  const state = new Map<string, { saved: number; profile: boolean; applications: Array<{ status: string }>; consent: boolean; courses: number }>();
  const trial = new Map<string, string>(); // user -> network hash
  const visits = new Map<string, number>();
  const calls: string[] = [];
  const emit = (referred: string, kind: FunnelEvent["kind"], detail = "") => {
    const a = atts.get(referred)!;
    if (events.some((e) => e.referredId === referred && e.kind === kind && e.detail === detail)) return false;
    events.push({ referredId: referred, referrerId: a.referrer, linkId: a.link, channel: a.channel, campaign: a.campaign, moment: a.moment, kind, detail, at: opts.now().toISOString() });
    return true;
  };
  const resolve = (code: string) => [...links.values()].find((l) => l.id === code) ?? null;

  const rpc: Rpc = async (fn, args) => {
    calls.push(fn);
    const ok = (data: unknown) => ({ data, error: null });
    switch (fn) {
      case "referral_link_create": {
        const key = `${args.p_owner}|${args.p_moment}|${args.p_channel}|${args.p_campaign}`;
        const hit = [...links.values()].find((l) => `${l.owner}|${l.moment}|${l.channel}|${l.campaign}` === key);
        if (hit) return ok({ code: hit.id, created: false });
        const id = `l${String(links.size + 1).padStart(9, "0")}x`.slice(0, 10);
        links.set(id, { id, owner: args.p_owner as string, moment: args.p_moment as string, channel: args.p_channel as string, campaign: args.p_campaign as string });
        return ok({ code: id, created: true });
      }
      case "referral_link_visit": {
        const l = resolve(args.p_code as string);
        if (!l) return ok({ valid: false });
        visits.set(l.id, (visits.get(l.id) ?? 0) + 1);
        return ok({ valid: true });
      }
      case "referral_record_network": {
        const a = atts.get(args.p_referred as string);
        if (!a) return ok({ recorded: false, reason: "unattributed" });
        if (a.network) return ok({ recorded: false, reason: "already_recorded" });
        const same = [...atts.entries()].filter(([id, x]) => id !== args.p_referred && x.referrer === a.referrer && x.network === args.p_hash && (x.status === "pending" || x.status === "activated")).length;
        const d = networkDecision({ networkHash: args.p_hash as string, referrerTrialHash: trial.get(a.referrer) ?? null, sameReferrerSameNetwork: same, hoursSinceSignup: (opts.now().getTime() - a.signedUpAt.getTime()) / 3_600_000 }, { velocity24h: opts.velocity ?? 30, maxPerNetwork: opts.cap ?? 2 });
        if (!d.recorded) return ok({ recorded: false, reason: d.reason });
        a.network = args.p_hash as string;
        if (d.hold && a.status === "pending") { a.status = "held"; a.reason = d.hold; emit(args.p_referred as string, "held", d.hold); }
        return ok({ recorded: true, held: Boolean(d.hold), reason: d.hold ?? null });
      }
      case "referral_evaluation_candidates":
        return ok([...atts.entries()].filter(([, a]) => a.status === "pending" || a.status === "activated").map(([id]) => id));
      case "referral_evaluate": {
        const id = args.p_referred as string;
        const a = atts.get(id);
        if (!a) return ok({ status: "unattributed" });
        if (a.status === "rejected") return ok({ status: "rejected" });
        if (!a.confirmed) return ok({ status: a.status, confirmed: false });
        const s = state.get(id) ?? { saved: 0, profile: false, applications: [], consent: false, courses: 0 };
        const d = evaluateActivation({ emailConfirmed: true, profileCompleted: s.profile, savedOpportunities: s.saved, coursesEnrolled: s.courses, applications: s.applications, signedUpAt: a.signedUpAt, now: opts.now(), status: a.status });
        d.behaviours.forEach((b) => emit(id, "behaviour", b));
        let activatedNow = false, rewardedNow = false;
        if (d.activate) {
          a.status = "activated"; emit(id, "activated"); activatedNow = true;
          const n = [...atts.values()].filter((x) => x.referrer === a.referrer && x.status === "activated").length;
          if (rewardDue(n, goal, rewards.has(a.referrer))) { rewards.add(a.referrer); rewardedNow = true; }
        }
        const outcomes = evaluateOutcomes({ status: a.status, consentAnonymousImprovement: s.consent, applications: s.applications, completedCourses: 0 }).filter((o) => emit(id, "outcome", o));
        return ok({ status: a.status, confirmed: true, behaviours: d.behaviours, activatedNow, rewardedNow, outcomesRecorded: outcomes });
      }
      case "referral_review": {
        const a = atts.get(args.p_referred as string)!;
        const next = reviewTransition(a.status, args.p_decision as "release" | "reject");
        if (!next) return { data: null, error: { message: "partners:bad_transition" } };
        a.status = next; emit(args.p_referred as string, next === "pending" ? "released" : "rejected", "reviewed");
        return ok({ status: next });
      }
      default:
        return { data: null, error: { message: `unexpected rpc ${fn}` } };
    }
  };

  /** What handle_new_user / claim_referral do in SQL, using the same domain rule. */
  const signup = (referred: string, code: string | null, now = opts.now()) => {
    if (!code) return;
    const l = resolve(code);
    const referrer = l?.owner ?? code; // a bare code is a member's own legacy code (the member id in this model)
    const recent = [...atts.values()].filter((x) => x.referrer === referrer && now.getTime() - x.signedUpAt.getTime() < 86_400_000).length;
    const d = attributionStatusAtSignup({ referrerId: referrer, referredId: referred, referrerSignupsLast24h: recent }, { velocity24h: opts.velocity ?? 30, maxPerNetwork: opts.cap ?? 2 });
    if (!d.attribute) return;
    if (atts.has(referred)) return; // first touch wins
    atts.set(referred, { referrer, link: l?.id ?? null, moment: l?.moment ?? "general", channel: l?.channel ?? "direct", campaign: l?.campaign ?? "", status: d.status, reason: d.reason, network: null, signedUpAt: now, confirmed: false });
    emit(referred, "signup");
    if (d.status === "held") emit(referred, "held", d.reason!);
  };
  const confirm = (id: string) => { const a = atts.get(id); if (a && !a.confirmed) { a.confirmed = true; emit(id, "email_confirmed"); } };
  return { rpc, atts, events, rewards, state, trial, visits, calls, signup, confirm };
}

let clock = new Date("2026-03-01T10:00:00Z");
const now = () => clock;
const advance = (h: number) => { clock = new Date(clock.getTime() + h * 3_600_000); };
const active = { saved: 2, profile: true, applications: [{ status: "in-progress" }], consent: false, courses: 0 };

test.describe("attribution survives invite -> signup -> activation -> outcome", () => {
  test.beforeEach(() => { clock = new Date("2026-03-01T10:00:00Z"); });

  test("one referred account keeps ONE attribution from the first click to the outcome", async () => {
    const db = simDb({ now });
    const link = await createTrackedLink(db.rpc, "referrer", { moment: "opportunity_discovery", channel: "whatsapp", campaign: "freshers_2026" });
    expect(link).toMatchObject({ ok: true, created: true });
    const code = (link as { code: string }).code;
    expect(await registerVisit(db.rpc, code.toUpperCase())).toEqual({ code, valid: true }); // codes are case-insensitive, normalised
    expect(await registerVisit(db.rpc, "nosuchcode")).toMatchObject({ valid: false });
    expect(db.visits.get(code)).toBe(1);

    db.signup("friend", code);
    expect(db.atts.get("friend")).toMatchObject({ referrer: "referrer", channel: "whatsapp", campaign: "freshers_2026", moment: "opportunity_discovery", status: "pending" });
    db.confirm("friend");
    expect(await recordNetwork(db.rpc, "friend", "n".repeat(64))).toMatchObject({ recorded: true, held: false });

    db.state.set("friend", { ...active, consent: true, applications: [{ status: "submitted" }] });
    advance(2);
    let r = await evaluateBatch(db.rpc);
    expect(r.activated).toBe(0); // two behaviours but only 2 hours old
    advance(30);
    r = await evaluateBatch(db.rpc);
    expect(r).toMatchObject({ examined: 1, activated: 1, outcomes: 1, errors: 0 });
    r = await evaluateBatch(db.rpc);
    expect(r).toMatchObject({ activated: 0, outcomes: 0 }); // idempotent

    const mine = db.events.filter((e) => e.referredId === "friend");
    expect(mine.map((e) => (e.detail ? `${e.kind}:${e.detail}` : e.kind))).toEqual([
      "signup", "email_confirmed", "behaviour:profile_completed", "behaviour:saved_opportunity", "behaviour:application_started", "activated", "outcome:application_submitted",
    ]);
    for (const e of mine) expect(e).toMatchObject({ referrerId: "referrer", linkId: code, channel: "whatsapp", campaign: "freshers_2026", moment: "opportunity_discovery" });
    expect(attributionIntact(mine)).toEqual({ intact: true, problems: [] });
  });

  test("the first inviter wins; a later code never moves an account", async () => {
    const db = simDb({ now });
    const a = (await createTrackedLink(db.rpc, "r1", {})) as { code: string };
    const b = (await createTrackedLink(db.rpc, "r2", { channel: "x" })) as { code: string };
    db.signup("friend", a.code);
    db.signup("friend", b.code);
    expect(db.atts.get("friend")!.referrer).toBe("r1");
    expect(firstTouch("r1", "r2")).toBe("r1");
    expect(firstTouch(null, "r2")).toBe("r2");
  });

  test("a legacy member code still attributes (channel direct), a tracked code carries moment, channel and campaign", async () => {
    const db = simDb({ now });
    db.signup("old-style", "abcd1234");
    expect(db.atts.get("old-style")).toMatchObject({ referrer: "abcd1234", channel: "direct", link: null, moment: "general" });
  });

  test("rewards come only after activation: confirmed accounts alone never pay, activated accounts at the goal pay once", async () => {
    const db = simDb({ now, goal: 3 });
    const { code } = (await createTrackedLink(db.rpc, "referrer", {})) as { code: string };
    for (const f of ["f1", "f2", "f3", "f4"]) { db.signup(f, code); db.confirm(f); }
    advance(48);
    expect((await evaluateBatch(db.rpc)).activated).toBe(0);
    expect(db.rewards.size).toBe(0); // four confirmed, none active: no reward
    db.state.set("f1", active); db.state.set("f2", active);
    expect(await evaluateBatch(db.rpc)).toMatchObject({ activated: 2, rewarded: 0 });
    db.state.set("f3", active); db.state.set("f4", active);
    expect(await evaluateBatch(db.rpc)).toMatchObject({ activated: 2, rewarded: 1 });
    expect([...db.rewards]).toEqual(["referrer"]);
    expect(await evaluateBatch(db.rpc)).toMatchObject({ activated: 0, rewarded: 0 });
  });

  test("anti-abuse in the flow: self referral, velocity and network cap", async () => {
    const db = simDb({ now, velocity: 3, cap: 2 });
    const { code } = (await createTrackedLink(db.rpc, "referrer", {})) as { code: string };
    db.signup("referrer", code); // self
    expect(db.atts.has("referrer")).toBe(false);
    for (const f of ["a", "b", "c", "d"]) db.signup(f, code);
    expect(db.atts.get("d")).toMatchObject({ status: "held", reason: "velocity" });
    // network cap: a, b ok on one network; c held
    expect((await recordNetwork(db.rpc, "a", "x".repeat(64)))).toMatchObject({ held: false });
    expect((await recordNetwork(db.rpc, "b", "x".repeat(64)))).toMatchObject({ held: false });
    expect((await recordNetwork(db.rpc, "c", "x".repeat(64)))).toMatchObject({ held: true, reason: "network_cap" });
    // referrer's own trial network
    db.trial.set("referrer", "t".repeat(64));
    advance(1);
    const { code: code2 } = (await createTrackedLink(db.rpc, "referrer", { channel: "x" })) as { code: string };
    clock = new Date(clock.getTime() + 25 * 3_600_000); // outside the velocity window
    db.signup("e", code2);
    expect(await recordNetwork(db.rpc, "e", "t".repeat(64))).toMatchObject({ held: true, reason: "same_network_as_referrer" });
    // held accounts never activate, even when everything else is perfect
    for (const h of ["c", "d", "e"]) { db.confirm(h); db.state.set(h, active); }
    advance(48);
    await evaluateBatch(db.rpc);
    for (const h of ["c", "d", "e"]) expect(db.atts.get(h)!.status).toBe("held");
    // a person releases one: it can then activate by the same rules
    expect(await reviewReferral(db.rpc, "e", "release", "admin@example.test")).toEqual({ status: "pending" });
    await evaluateBatch(db.rpc);
    expect(db.atts.get("e")!.status).toBe("activated");
    // a rejected account is final
    await reviewReferral(db.rpc, "c", "reject", "admin@example.test");
    await expect(reviewReferral(db.rpc, "c", "release", "admin@example.test")).rejects.toThrow(/bad_transition/);
  });

  test("outcomes are recorded only with the member's consent, and never for accounts that did not activate", async () => {
    const db = simDb({ now });
    const { code } = (await createTrackedLink(db.rpc, "referrer", {})) as { code: string };
    for (const f of ["consenting", "private", "inactive"]) { db.signup(f, code); db.confirm(f); }
    db.state.set("consenting", { ...active, applications: [{ status: "submitted" }], consent: true });
    db.state.set("private", { ...active, applications: [{ status: "submitted" }], consent: false });
    db.state.set("inactive", { saved: 0, profile: false, applications: [{ status: "submitted" }], consent: true, courses: 0 });
    advance(48);
    await evaluateBatch(db.rpc);
    const outcomeFor = (id: string) => db.events.some((e) => e.referredId === id && e.kind === "outcome");
    expect(outcomeFor("consenting")).toBe(true);
    expect(outcomeFor("private")).toBe(false);
    expect(outcomeFor("inactive")).toBe(false);
  });

  test("a ledger that breaks the rules is reported, not accepted", () => {
    const e = (kind: FunnelEvent["kind"], at: string, over: Partial<FunnelEvent> = {}): FunnelEvent => ({ referredId: "f", referrerId: "r", linkId: "l", channel: "x", campaign: "", moment: "general", kind, detail: kind === "behaviour" ? "saved_opportunity" : kind === "outcome" ? "application_submitted" : "", at, ...over });
    expect(attributionIntact([e("signup", "1"), e("email_confirmed", "2"), e("activated", "3"), e("outcome", "4")]).intact).toBe(true);
    expect(attributionIntact([e("signup", "1"), e("email_confirmed", "2", { channel: "tiktok" })]).problems.join()).toMatch(/channel changed/);
    expect(attributionIntact([e("signup", "1"), e("outcome", "2")]).problems.join()).toMatch(/never activated/);
    expect(attributionIntact([e("signup", "1"), e("activated", "2")]).problems.join()).toMatch(/without a confirmed email/);
    expect(attributionIntact([e("email_confirmed", "1"), e("signup", "2")]).problems.join()).toMatch(/precedes the signup/);
    expect(attributionIntact([e("signup", "1"), e("signup", "2")]).problems.join()).toMatch(/one signup/);
  });
});

test.describe("tracked links and the join route", () => {
  test("codes: normalised, bounded, recognised", () => {
    expect(normaliseCode("AbC-12_34 ../../x")).toBe("abc1234x");
    expect(normaliseCode(null)).toBe("");
    expect(normaliseCode("a".repeat(40))).toHaveLength(16);
    expect(isInviteCode("abcdef1234")).toBe(true); // tracked link: 10 chars
    expect(isInviteCode("abcd1234")).toBe(true); // legacy profile code: 8 hex
    expect(isInviteCode("short")).toBe(false);
    expect(isInviteCode("ghijklmn")).toBe(false); // 8 chars but not hex
    expect(inviteUrl("https://providia.app/", "abcdef1234")).toBe("https://providia.app/join/abcdef1234");
    expect(shareUrl("https://providia.app", "a".repeat(20))).toBe(`https://providia.app/join/share/${"a".repeat(20)}`);
  });

  test("link input is validated against closed lists; free text cannot enter analytics", () => {
    expect(validateLinkInput({})).toEqual({ ok: true, moment: "general", channel: "direct", campaign: "" });
    expect(validateLinkInput({ channel: "whatsapp", moment: "learning_milestone", campaign: "term-1_a" })).toMatchObject({ ok: true });
    expect(validateLinkInput({ channel: "<script>" })).toEqual({ ok: false, error: "bad_channel" });
    expect(validateLinkInput({ moment: "free text" })).toEqual({ ok: false, error: "bad_moment" });
    expect(validateLinkInput({ campaign: "Has Space" })).toEqual({ ok: false, error: "bad_campaign" });
    expect(isChannel("whatsapp")).toBe(true);
    expect(isChannel("evil")).toBe(false);
  });

  test("/join/<code> remembers the code in the strictly necessary first-party cookie and forwards it to sign-up", async () => {
    const res = await joinRoute(new NextRequest("https://providia.app/join/ABCDEF1234"), { params: Promise.resolve({ code: "ABCDEF1234" }) });
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname + new URL(res.headers.get("location")!).search).toBe("/signup?ref=abcdef1234");
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/pv_ref=abcdef1234/);
    expect(cookie).toMatch(/Max-Age=2592000/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).not.toMatch(/Domain=/i); // first party only
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  });

  test("/join/<junk> sets no cookie and does not echo the junk", async () => {
    const res = await joinRoute(new NextRequest("https://providia.app/join/%3Cscript%3E"), { params: Promise.resolve({ code: "<>" }) });
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(new URL(res.headers.get("location")!).pathname).toBe("/signup");
    expect(new URL(res.headers.get("location")!).search).toBe("");
  });
});
