import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { ALLOWED_SURFACES, DENY_RULES, checkSurface, isDeniedSurface, matchDenyRule, scanParamNames, surfaceArea } from "../../src/domain/experiments/surfaces";
import { parseDefinition } from "../../src/domain/experiments/definition";
import { baseDefinition, clone } from "./experiments-fixture";

const sql = readFileSync("supabase/migrations/0080_experiments_registry.sql", "utf8");
const doc = readFileSync("docs/EXPERIMENTS.md", "utf8");

test.describe("experiments: allow-list and hard deny-list", () => {
  test("every concern in the mandate is on the deny list and each is documented", () => {
    const concerns: Array<[string, string]> = [
      ["scholarship.deadline_banner", "scholarship_truth"],
      ["opportunity_fact.amount", "scholarship_truth"],
      ["eligibility.result_copy", "eligibility_truth"],
      ["verification.badge_style", "verification"],
      ["evidence.level_labels", "evidence_rules"],
      ["readiness.threshold", "readiness_rules"],
      ["mastery.pass_mark", "mastery_rules"],
      ["assessment.grading", "mastery_rules"],
      ["certificate.issue_rule", "certificates"],
      ["security.headers", "security"],
      ["auth.login_flow", "authentication"],
      ["session.timeout", "authentication"],
      ["payment.checkout", "payment_authority"],
      ["pricing.entitlement", "payment_authority"],
      ["pricing.amount", "payment_authority"],
      ["subscription.gate", "payment_authority"],
      ["scam.verdict_wording", "scam_analysis"],
      ["ranking.opportunity_order", "ranking_truth"],
      ["plus_status.boost", "ranking_truth"],
      ["canonical.record", "truth_change"],
    ];
    for (const [surface, rule] of concerns) {
      expect(isDeniedSurface(surface), surface).toBe(true);
      expect(matchDenyRule(surface)?.id, surface).toBe(rule);
      expect(checkSurface(surface)?.code, surface).toBe("denied");
    }
    for (const r of DENY_RULES) expect(doc, `docs/EXPERIMENTS.md must document deny rule ${r.id}`).toContain(r.id);
  });

  test("default is deny: a surface that is not on the allow-list is refused", () => {
    expect(checkSurface("footer.colour")?.code).toBe("not_allowed");
    expect(checkSurface("")?.code).toBe("not_allowed");
    expect(checkSurface("__proto__")?.code).toBe("not_allowed");
    expect(checkSurface("constructor")?.code).toBe("not_allowed");
    expect(checkSurface("toString")?.code).toBe("not_allowed");
  });

  test("allowed surfaces pass, are case-insensitive, and none of them trips the deny list", () => {
    for (const id of Object.keys(ALLOWED_SURFACES)) {
      expect(isDeniedSurface(id), `${id} must not be denied`).toBe(false);
      const issue = checkSurface(id, { billingOptIn: true });
      expect(issue, id).toBeNull();
      expect(surfaceArea(id)).not.toBeNull();
    }
    expect(checkSurface("COPY.CTA_LABEL")).toBeNull();
    expect(Object.keys(ALLOWED_SURFACES).length).toBeGreaterThanOrEqual(15);
  });

  test("every area from the mandate has at least one experimentable surface", () => {
    const areas = new Set(Object.values(ALLOWED_SURFACES).map((s) => s.area));
    for (const a of ["search", "product", "learning", "conversion", "distribution", "referrals", "partnerships"]) expect(areas.has(a as never), a).toBe(true);
  });

  test("pricing presentation needs the billing owner's opt-in; price and entitlement stay denied even with it", () => {
    expect(checkSurface("pricing.presentation")?.code).toBe("billing_opt_in_required");
    expect(checkSurface("pricing.presentation", { billingOptIn: true })).toBeNull();
    expect(checkSurface("pricing.amount", { billingOptIn: true })?.code).toBe("denied");
    expect(checkSurface("pricing.entitlement", { billingOptIn: true })?.code).toBe("denied");
  });

  test("variant parameter NAMES are scanned at any depth", () => {
    expect(scanParamNames({ label: "Hello", nested: { list: [{ eligibility_override: true }] } }).map((i) => i.rule)).toEqual(["eligibility_truth"]);
    expect(scanParamNames({ label: "Find a scholarship you can win" })).toEqual([]); // values are not scanned, only names
    expect(scanParamNames({ certificate_style: "x" })[0]?.rule).toBe("certificates");
  });

  test("an experiment definition touching a denied surface fails validation (surface, touched surface, parameter name)", () => {
    const a = baseDefinition({ surface: "eligibility.result_copy" });
    const ra = parseDefinition(a);
    expect(ra.ok).toBe(false);
    if (!ra.ok) expect(ra.issues.map((i) => i.code)).toContain("denied_surface");

    const b = clone(baseDefinition());
    b.variants[1]!.touches = ["certificate.layout"];
    const rb = parseDefinition(b);
    expect(rb.ok).toBe(false);
    if (!rb.ok) expect(rb.issues.some((i) => i.code === "denied_surface" && i.path.includes("touches"))).toBe(true);

    const c = clone(baseDefinition());
    c.variants[1]!.params = { price_amount: 5 };
    const rc = parseDefinition(c);
    expect(rc.ok).toBe(false);
    if (!rc.ok) expect(rc.issues.some((i) => i.code === "denied_surface" && i.path.includes("price_amount"))).toBe(true);
  });

  test("the SQL deny function carries exactly the TypeScript deny rules (no drift)", () => {
    const fn = sql.slice(sql.indexOf("experiments_surface_deny_rule(p text)"), sql.indexOf("experiments_json_keys"));
    const rows = [...fn.matchAll(/\('([a-z_]+)', array\[([^\]]*)\]\)/g)].map((m) => ({ id: m[1]!, tokens: [...m[2]!.matchAll(/'([^']+)'/g)].map((t) => t[1]!) }));
    expect(rows.map((r) => r.id)).toEqual(DENY_RULES.map((r) => r.id));
    for (const r of rows) expect(r.tokens, r.id).toEqual([...DENY_RULES.find((d) => d.id === r.id)!.tokens]);
  });

  test("the SQL allow-list table carries exactly the TypeScript allow-list (no drift)", () => {
    const seed = sql.slice(sql.indexOf("insert into public.experiment_surfaces"), sql.indexOf("-- ───────────────────────── hard DENY list"));
    const rows = [...seed.matchAll(/\('([a-z_.]+)', '([a-z]+)', (true|false), (true|false), '/g)].map((m) => ({ key: m[1]!, area: m[2]!, billing: m[3] === "true", messages: m[4] === "true" }));
    expect(rows.map((r) => r.key).sort()).toEqual(Object.keys(ALLOWED_SURFACES).sort());
    for (const r of rows) {
      const ts = ALLOWED_SURFACES[r.key]!;
      expect(r.area, r.key).toBe(ts.area);
      expect(r.billing, r.key).toBe(Boolean(ts.requiresBillingOptIn));
      expect(r.messages, r.key).toBe(Boolean(ts.messagesUsers));
    }
  });
});
