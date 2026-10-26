import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  canSend, composeOutreach, contentHash, hasOpenOutreach, hostOf, leadsWithUtility, outreachBlockers, underDomain, UTILITIES, type OutreachState, type TargetFacts,
} from "../../src/domain/partners/outreach";
import { dispatchOutreach, draftOutreach, liveSendEnabled, textToHtml, type CatalogueFacts, type Mailer } from "../../src/lib/partners/outreach";
import { catalogueFacts } from "../../src/lib/partners/catalogue-facts";
import type { Rpc } from "../../src/lib/partners/rpc";
import type { Opportunity } from "../../src/data/types";

const sql = readFileSync("supabase/migrations/0078_partner_outreach_controls.sql", "utf8");
const NOW = new Date("2026-03-01T12:00:00Z");
const verifiedPa = [{ providerId: "provider:pa", domain: "pa.org", verified: true }];
const target = (o: Partial<TargetFacts> = {}): TargetFacts => ({
  providerId: "provider:pa",
  contact: { id: 1, providerId: "provider:pa", purpose: "partnership", kind: "email", value: "partnerships@pa.org" },
  channel: "email", domains: verifiedPa, suppressions: [], sentAt: [], now: NOW, ...o,
});

test.describe("partner targeting: verified institutions only", () => {
  test("a clean target passes", () => expect(outreachBlockers(target())).toBe("ok"));

  test("every way of being unverified or guessed is refused, in a fixed order", () => {
    expect(outreachBlockers(target({ providerId: null }))).toBe("no_provider");
    expect(outreachBlockers(target({ domains: [{ providerId: "provider:pa", domain: "pa.org", verified: false }] }))).toBe("provider_unverified");
    expect(outreachBlockers(target({ domains: [{ providerId: "provider:other", domain: "pa.org", verified: true }] }))).toBe("provider_unverified");
    expect(outreachBlockers(target({ contact: null }))).toBe("no_contact");
    expect(outreachBlockers(target({ contact: { id: 2, providerId: "provider:other", purpose: "partnership", kind: "email", value: "x@pa.org" } }))).toBe("contact_not_provider");
    expect(outreachBlockers(target({ contact: { id: 3, providerId: "provider:pa", purpose: "corrections", kind: "email", value: "corrections@pa.org" } }))).toBe("contact_wrong_purpose");
    expect(outreachBlockers(target({ channel: "form" }))).toBe("contact_channel_mismatch");
    expect(outreachBlockers(target({ contact: { id: 4, providerId: "provider:pa", purpose: "partnership", kind: "email", value: "someone@gmail.com" } }))).toBe("contact_domain_unverified");
  });

  test("lookalike and suffix tricks do not pass the domain check", () => {
    expect(underDomain("pa.org", "pa.org")).toBe(true);
    expect(underDomain("careers.pa.org", "pa.org")).toBe(true);
    expect(underDomain("pa.org.evil.example", "pa.org")).toBe(false);
    expect(underDomain("notpa.org", "pa.org")).toBe(false);
    expect(underDomain("evil-pa.org", "pa.org")).toBe(false);
    for (const value of ["x@pa.org.evil.example", "x@notpa.org", "x@evil-pa.org"]) {
      expect(outreachBlockers(target({ contact: { id: 5, providerId: "provider:pa", purpose: "partnership", kind: "email", value } })), value).toBe("contact_domain_unverified");
    }
    expect(hostOf({ kind: "form_url", value: "https://forms.pa.org/partners" })).toBe("forms.pa.org");
    // userinfo tricks: the text before "@" is never taken as the host, so this stays outside pa.org
    expect(underDomain(hostOf({ kind: "form_url", value: "https://pa.org@evil.example/x" })!, "pa.org")).toBe(false);
    expect(outreachBlockers(target({ channel: "form", contact: { id: 6, providerId: "provider:pa", purpose: "partnership", kind: "form_url", value: "https://forms.pa.org/partners" } }))).toBe("ok");
    expect(outreachBlockers(target({ channel: "form", contact: { id: 7, providerId: "provider:pa", purpose: "partnership", kind: "form_url", value: "http://forms.pa.org/partners" } }))).toBe("contact_domain_unverified");
  });

  test("suppression (provider, domain, contact) and cool-down block", () => {
    expect(outreachBlockers(target({ suppressions: [{ scope: "provider", value: "provider:pa" }] }))).toBe("partner_suppressed");
    expect(outreachBlockers(target({ suppressions: [{ scope: "domain", value: "pa.org" }] }))).toBe("partner_suppressed");
    expect(outreachBlockers(target({ suppressions: [{ scope: "contact", value: "partnerships@pa.org" }] }))).toBe("partner_suppressed");
    expect(outreachBlockers(target({ suppressions: [{ scope: "domain", value: "other.org" }] }))).toBe("ok");
    expect(outreachBlockers(target({ sentAt: ["2026-02-10T00:00:00Z"] }))).toBe("cooldown_active"); // 19 days ago
    expect(outreachBlockers(target({ sentAt: ["2026-01-10T00:00:00Z"] }))).toBe("ok"); // 50 days ago
    expect(outreachBlockers(target({ sentAt: ["2026-02-10T00:00:00Z"], cooldownDays: 10 }))).toBe("ok");
  });

  test("one open outreach per partner and topic", () => {
    const ex = [{ partnerId: "p1", topic: "roadmap", status: "planned" as const }, { partnerId: "p2", topic: "roadmap", status: "replied" as const }, { partnerId: "p3", topic: "roadmap", status: "sent" as const }];
    expect(hasOpenOutreach(ex, "p1", "roadmap")).toBe(true);
    expect(hasOpenOutreach(ex, "p1", "opportunity-feed")).toBe(false);
    expect(hasOpenOutreach(ex, "p2", "roadmap")).toBe(false); // resolved
    expect(hasOpenOutreach(ex, "p3", "roadmap")).toBe(true); // sent, awaiting an answer
  });

  test("the SQL gate states the same rules", () => {
    for (const code of ["no_provider", "provider_unverified", "no_contact", "contact_not_provider", "contact_wrong_purpose", "contact_channel_mismatch", "contact_domain_unverified", "partner_suppressed", "cooldown_active"]) expect(sql, code).toContain(`'${code}'`);
    expect(sql).toMatch(/verification_state = 'verified'/);
    expect(sql).toMatch(/c\.purpose <> 'partnership'/);
    expect(sql).toMatch(/\(v_host = d\.domain or v_host like '%\.' \|\| d\.domain\)/);
    expect(sql).toMatch(/create unique index if not exists growth_outreach_one_open on public\.growth_outreach \(partner_id, topic\) where status in \('planned', 'sent'\)/);
    expect(sql).toMatch(/'partner_outreach_cooldown_days', '45'/);
    expect(sql).toMatch(/growth:approval_is_human_only/);
    expect(sql).toMatch(/growth:outreach_not_approved/);
  });
});

test.describe("no unapproved send, ever", () => {
  const draft = (o: Partial<OutreachState> = {}): OutreachState => {
    const subject = "A free feed", body = "Here is a free feed.";
    return { status: "planned", approvalState: "approved", approvedHash: contentHash(subject, body), subject, body, ...o };
  };

  test("the hash is sha256(subject + newline + body) exactly like the database computes it", () => {
    expect(contentHash("S", "B")).toBe(createHash("sha256").update("S\nB", "utf8").digest("hex"));
    expect(sql).toMatch(/encode\(sha256\(convert_to\(coalesce\(new\.subject, ''\) \|\| E'\\n' \|\| new\.body, 'UTF8'\)\), 'hex'\)/);
    expect(contentHash("é", "ß")).toBe(createHash("sha256").update("é\nß", "utf8").digest("hex"));
  });

  test("canSend is true only for an approved, unedited, planned message to a clear target", () => {
    expect(canSend(draft(), target())).toEqual({ ok: true });
    expect(canSend(draft({ approvalState: "draft" }), target())).toEqual({ ok: false, reason: "not_approved" });
    expect(canSend(draft({ approvalState: "rejected" }), target())).toEqual({ ok: false, reason: "not_approved" });
    expect(canSend(draft({ approvedHash: null }), target())).toEqual({ ok: false, reason: "not_approved" });
    expect(canSend(draft({ body: "Here is a free feed. (edited)" }), target())).toEqual({ ok: false, reason: "content_changed" });
    expect(canSend(draft({ status: "sent" }), target())).toEqual({ ok: false, reason: "not_planned" });
    expect(canSend(draft({ subject: null }), target())).toEqual({ ok: false, reason: "incomplete" });
    expect(canSend(draft(), target({ suppressions: [{ scope: "domain", value: "pa.org" }] }))).toEqual({ ok: false, reason: "partner_suppressed" });
    expect(canSend(draft(), target({ sentAt: ["2026-02-25T00:00:00Z"] }))).toEqual({ ok: false, reason: "cooldown_active" });
  });

  /** A faithful stand-in for the SQL pre-flight and the recording call, built from the same domain rule. */
  function fakeDb(o: OutreachState, t: TargetFacts) {
    const calls: string[] = [];
    const rpc: Rpc = async (fn, args) => {
      calls.push(`${fn}:${args.p_mode ?? ""}`);
      if (fn === "partners_send_preflight") {
        const d = canSend(o, t);
        return { data: d.ok ? { ok: true, to: t.contact!.value, channel: t.channel, subject: o.subject, body: o.body, contentHash: o.approvedHash } : { ok: false, reason: d.reason }, error: null };
      }
      if (fn === "partners_mark_dispatched") {
        if (!canSend(o, t).ok && args.p_mode !== "manual") return { data: null, error: { message: "growth:outreach_not_approved" } };
        return { data: { status: args.p_mode === "export" ? "planned" : "sent" }, error: null };
      }
      if (fn === "partners_claim_send") {
        const d = canSend(o, t);
        return { data: d.ok ? { ok: true, to: t.contact!.value, channel: t.channel, subject: o.subject, body: o.body, contentHash: o.approvedHash } : { ok: false, reason: d.reason }, error: null };
      }
      if (fn === "partners_release_send_claim") return { data: true, error: null };
      return { data: null, error: { message: `unexpected ${fn}` } };
    };
    return { rpc, calls };
  }
  const LIVE = { PARTNER_OUTREACH_SEND: "1" };

  test("EXHAUSTIVE: across every combination of approval, edit state, target state and mode, the mailer runs only when everything is approved and clear", async () => {
    let attempts = 0, sends = 0;
    for (const approval of ["draft", "approved", "rejected"] as const)
      for (const edited of [false, true])
        for (const status of ["planned", "sent"] as const)
          for (const blocker of ["none", "suppressed", "cooldown", "unverified", "no_contact"] as const)
            for (const mode of ["dry_run", "export", "email"] as const)
              for (const live of [false, true]) {
                const subject = "S", body = "B";
                const o = draft({ approvalState: approval, status, subject, body: edited ? "B edited" : body, approvedHash: approval === "approved" ? contentHash(subject, body) : null });
                const t = target({
                  suppressions: blocker === "suppressed" ? [{ scope: "domain", value: "pa.org" }] : [],
                  sentAt: blocker === "cooldown" ? ["2026-02-25T00:00:00Z"] : [],
                  domains: blocker === "unverified" ? [] : verifiedPa,
                  contact: blocker === "no_contact" ? null : target().contact,
                });
                const { rpc, calls } = fakeDb(o, t);
                let mailed = 0;
                const mailer: Mailer = async () => { mailed++; return true; };
                const r = await dispatchOutreach(rpc, { id: "o1", mode, actor: "admin@example.test", mailer, env: live ? LIVE : {} });
                attempts++;
                const mayGo = approval === "approved" && !edited && status === "planned" && blocker === "none";
                if (mailed) { sends++; expect(mayGo && mode === "email" && live, JSON.stringify({ approval, edited, status, blocker, mode, live })).toBe(true); }
                expect(r.sent === true, JSON.stringify({ approval, edited, status, blocker, mode, live })).toBe(mayGo && mode === "email" && live);
                if (!mayGo) expect(calls.filter((c) => c.startsWith("partners_mark_dispatched")), "no state change for a refused message").toEqual([]);
              }
    expect(attempts).toBe(3 * 2 * 2 * 5 * 3 * 2);
    expect(sends).toBe(1); // exactly one combination may send
  });

  test("dry run is the default: it shows what would be sent, sends nothing, records nothing", async () => {
    const o = draft(), t = target();
    const { rpc, calls } = fakeDb(o, t);
    let mailed = false;
    const r = await dispatchOutreach(rpc, { id: "o1", mode: "dry_run", actor: "a@b.c", mailer: async () => ((mailed = true), true), env: LIVE });
    expect(r).toMatchObject({ mode: "dry_run", sent: false, wouldSendTo: "partnerships@pa.org", subject: "A free feed" });
    expect(mailed).toBe(false);
    expect(calls).toEqual(["partners_send_preflight:"]);
  });

  test("live sending needs PARTNER_OUTREACH_SEND=1 as well as approval", async () => {
    expect(liveSendEnabled({})).toBe(false);
    expect(liveSendEnabled({ PARTNER_OUTREACH_SEND: "true" })).toBe(false);
    expect(liveSendEnabled({ PARTNER_OUTREACH_SEND: "1" })).toBe(true);
    const { rpc } = fakeDb(draft(), target());
    expect(await dispatchOutreach(rpc, { id: "o1", mode: "email", actor: "a@b.c", mailer: async () => true, env: {} })).toEqual({ mode: "refused", sent: false, reason: "live_send_disabled" });
  });

  test("a failed email is never recorded as sent", async () => {
    const { rpc, calls } = fakeDb(draft(), target());
    const r = await dispatchOutreach(rpc, { id: "o1", mode: "email", actor: "a@b.c", mailer: async () => false, env: LIVE });
    expect(r).toEqual({ mode: "failed", sent: false, reason: "mailer_failed" });
    expect(calls.some((c) => c.startsWith("partners_mark_dispatched"))).toBe(false);
  });

  test("a pre-flight that disagrees with the text (hash mismatch) is refused before any send", async () => {
    const rpc: Rpc = async (fn) => (fn === "partners_send_preflight" ? { data: { ok: true, to: "partnerships@pa.org", channel: "email", subject: "S", body: "tampered", contentHash: contentHash("S", "B") }, error: null } : { data: null, error: { message: "unexpected" } });
    let mailed = false;
    expect(await dispatchOutreach(rpc, { id: "o", mode: "email", actor: "a@b.c", mailer: async () => ((mailed = true), true), env: LIVE })).toEqual({ mode: "refused", sent: false, reason: "content_changed" });
    expect(mailed).toBe(false);
  });

  test("export for hand sending only records an export, and a form or phone contact is never emailed", async () => {
    const { rpc, calls } = fakeDb(draft(), target());
    const r = await dispatchOutreach(rpc, { id: "o1", mode: "export", actor: "a@b.c" });
    expect(r).toMatchObject({ mode: "export", sent: false, to: "partnerships@pa.org" });
    expect(calls).toEqual(["partners_send_preflight:", "partners_mark_dispatched:export"]);
    const formDb = fakeDb(draft(), target({ channel: "form", contact: { id: 9, providerId: "provider:pa", purpose: "partnership", kind: "form_url", value: "https://forms.pa.org/p" } }));
    expect(await dispatchOutreach(formDb.rpc, { id: "o", mode: "email", actor: "a@b.c", mailer: async () => true, env: LIVE })).toEqual({ mode: "refused", sent: false, reason: "not_an_email_channel" });
  });

  test("email bodies are escaped plain text", () => {
    expect(textToHtml("Hello <b>x</b>\n\nSecond & third")).toBe('<p style="margin:0 0 14px">Hello &lt;b&gt;x&lt;/b&gt;</p><p style="margin:0 0 14px">Second &amp; third</p>');
  });

  test("SQL: the gate cannot be bypassed by the growth operator role and withdraws approval on edit", () => {
    expect(sql).toMatch(/if current_user = 'growth_owner' then/);
    expect(sql).toMatch(/new\.approval_state := 'draft'; new\.approved_by := null; new\.approved_at := null; new\.approved_hash := null/);
    expect(sql).toMatch(/if new\.status <> 'sent' then raise exception 'growth:bad_transition'/);
    expect(sql).toMatch(/create trigger growth_outreach_gate before insert or update on public\.growth_outreach/);
  });
});

test.describe("utility-led outreach content", () => {
  const facts = { providerName: "PA Foundation", verifiedListings: 3, lastVerified: "2026-02-20", siteUrl: "https://providia.app" };

  test("every utility leads with something usable and never with 'partner with us'", () => {
    for (const u of UTILITIES) {
      const d = composeOutreach(u, facts);
      expect(leadsWithUtility(d.body), u).toBe(true);
      expect(d.body).not.toMatch(/partner with us|we would love to partner|synerg|exciting opportunity/i);
      expect(d.subject).not.toMatch(/partner/i);
      expect(d.body).toContain("/embed/v1/");
      expect(d.body).toMatch(/reply "no"/);
      expect(d.subject.length).toBeLessThanOrEqual(200);
      expect(d.topic).toMatch(/^[a-z0-9][a-z0-9_-]{0,79}$/);
    }
    expect(leadsWithUtility("Hello,\n\nWe would love to partner with us on a collaboration.\n\nBye")).toBe(false);
  });

  test("figures come only from the facts: no invented numbers, and a zero is stated as a zero", () => {
    expect(composeOutreach("opportunity_feed", facts).body).toContain("3 verified opportunities from PA Foundation");
    expect(composeOutreach("opportunity_feed", facts).body).toContain("2026-02-20");
    expect(composeOutreach("opportunity_feed", { ...facts, verifiedListings: 1 }).body).toContain("1 verified opportunity from PA Foundation");
    const none = composeOutreach("funding_intelligence", { ...facts, verifiedListings: 0, lastVerified: null });
    expect(none.body).toContain("does not currently list a PA Foundation opportunity");
    expect(none.body).not.toMatch(/\b0 verified/);
    for (const u of UTILITIES) expect(composeOutreach(u, facts).body.replace(/<iframe[\s\S]*?<\/iframe>/g, "")).not.toMatch(/\d+%|\b\d{2,} (students|universities|partners|users)\b|trusted by|used by/i);
  });

  test("it makes no claim it cannot keep: no cookies, read-only, attribution link, can be limited", () => {
    const b = composeOutreach("roadmap", facts).body;
    expect(b).toMatch(/no account/);
    expect(b).toMatch(/no cookies/);
    expect(b).toMatch(/cannot change any data/);
    expect(b).toMatch(/Powered by Providia/);
  });

  test("drafting needs an ELIGIBLE target and uses honest catalogue counts by provider identity", async () => {
    const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const rpc: Rpc = async (fn, args) => {
      calls.push({ fn, args });
      if (fn === "partners_eligible_targets") return { data: [{ provider_id: "provider:pa", provider_slug: "pa", provider_name: "PA Foundation", contact_id: 7, contact_kind: "email", partner_id: null }], error: null };
      if (fn === "partners_ensure_partner") return { data: "partner-1", error: null };
      return { data: { outreachId: "o1", contentHash: "h".repeat(64) }, error: null };
    };
    const cf: CatalogueFacts = { listingsFor: (id) => (id === "provider:pa" ? { count: 2, lastVerified: "2026-02-01" } : { count: 0, lastVerified: null }) };
    expect(await draftOutreach(rpc, cf, "https://providia.app", { providerId: "provider:zz", utility: "roadmap", actor: "a@b.c" })).toEqual({ ok: false, error: "not_eligible" });
    expect(await draftOutreach(rpc, cf, "https://providia.app", { providerId: "provider:pa", utility: "nonsense", actor: "a@b.c" })).toEqual({ ok: false, error: "bad_utility" });
    const r = await draftOutreach(rpc, cf, "https://providia.app", { providerId: "provider:pa", utility: "opportunity_feed", actor: "a@b.c" });
    expect(r).toMatchObject({ ok: true, outreachId: "o1" });
    const draftCall = calls.find((c) => c.fn === "partners_draft_outreach")!;
    expect(draftCall.args).toMatchObject({ p_contact: 7, p_channel: "email", p_utility: "opportunity_feed", p_topic: "opportunity-feed" });
    expect(String(draftCall.args.p_body)).toContain("2 verified opportunities from PA Foundation");
    expect(calls.map((c) => c.fn)).not.toContain("partners_approve_outreach"); // drafting never approves
  });

  test("catalogue counts attribute a listing to a provider only by permanent identity, never by name", () => {
    const o = (over: Partial<Opportunity>): Opportunity => ({ id: "x", slug: "x", title: "T", shortTitle: "T", summary: "", provider: "PA Foundation", trust: "verified", country: "NG", continent: "africa", levels: [], fields: [], funding: "full", amountText: "", deadline: "2026-06-01", badges: [], eligibility: { countries: "any" }, requirements: [], officialUrl: "https://pa.org", lastVerified: "2026-02-20", scamSignals: [], ...over }) as Opportunity;
    const dom = { providerId: "provider:pa", providerSlug: "pa", programmeId: "programme:pa:x", programmeSlug: "x", cycleId: "c", cycleKey: "1", kind: "scholarship" as const, legacySlug: "x" };
    const opps = [o({ domain: dom }), o({ id: "y", slug: "y" }), o({ id: "z", slug: "z", domain: dom, trust: "warning" as const, scamSignals: ["asks-payment"] }), o({ id: "w", slug: "w", domain: dom, deadline: "2025-01-01" })];
    expect(catalogueFacts("2026-03-01", opps).listingsFor("provider:pa")).toEqual({ count: 1, lastVerified: "2026-02-20" });
    expect(catalogueFacts("2026-03-01", opps).listingsFor("provider:none")).toEqual({ count: 0, lastVerified: null });
  });
});
