import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { ALLOWED_KEYS, buildSharePayload, MOMENTS, PRIVATE_KEYS, resolveShareView, type ShareCatalogue } from "../../src/domain/partners/moments";

const catalogue: ShareCatalogue = {
  opportunity: (s) => (s === "chevening" ? { title: "Chevening Scholarship", programmeSlug: "chevening", deadline: "2026-11-05" } : s === "xss" ? { title: "<img src=x onerror=alert(1)>", programmeSlug: 'a"b', deadline: null } : null),
  course: (s) => (s === "ai-fundamentals" ? { title: "AI fundamentals" } : null),
  role: (s) => (s === "ai-agent-engineer" ? { name: "AI agent engineer" } : null),
};

// Everything a member has that must never be in a share, whatever the request says.
const PRIVATE_VALUES = { full_name: "Ada Lovelace", email: "ada@example.com", cgpa: "4.50", country: "NG", institution: "Secret University", phone: "+2348012345678", dob: "2003-01-01", document: "passport.pdf" };

test.describe("value-moment shares: privacy", () => {
  test("every moment has an allow-list and none of them can carry profile or account data", () => {
    expect(MOMENTS.length).toBe(5);
    const everything = new Set(Object.values(ALLOWED_KEYS).flat());
    for (const bad of Object.keys(PRIVATE_VALUES)) expect(everything.has(bad), bad).toBe(false);
    for (const k of everything) expect(k).toMatch(/^(opportunities|opportunity|role|course|verdict|band|milestone|status)$/);
  });

  test("a request carrying any profile field is refused, never silently trimmed", () => {
    for (const moment of MOMENTS) {
      for (const [k, v] of Object.entries(PRIVATE_VALUES)) {
        const base: Record<string, unknown> = moment === "opportunity_discovery" ? { opportunities: ["chevening"] } : moment === "readiness_diagnosis" ? { role: "ai-agent-engineer" } : moment === "learning_milestone" ? { course: "ai-fundamentals", milestone: "started" } : { opportunity: "chevening" };
        const r = buildSharePayload({ moment, values: { ...base, [k]: v } });
        expect(r.ok, `${moment}+${k}`).toBe(false);
        if (!r.ok) expect(r.error).toBe("forbidden_key");
      }
    }
  });

  test("result keys (verdict, band, status) are stored only when the member explicitly chose them", () => {
    expect(PRIVATE_KEYS).toEqual(["verdict", "band", "status"]);
    const withoutChoice = buildSharePayload({ moment: "eligibility_insight", values: { opportunity: "chevening", verdict: "likely" } });
    expect(withoutChoice).toMatchObject({ ok: false, error: "private_field_not_chosen" });
    const chosen = buildSharePayload({ moment: "eligibility_insight", values: { opportunity: "chevening", verdict: "likely" }, fields: ["verdict"] });
    expect(chosen).toMatchObject({ ok: true, fields: ["verdict"] });
    const looked = buildSharePayload({ moment: "eligibility_insight", values: { opportunity: "chevening" } });
    expect(looked.ok && "verdict" in looked.payload).toBe(false);
    expect(buildSharePayload({ moment: "eligibility_insight", values: { opportunity: "chevening" }, fields: ["verdict"] })).toMatchObject({ ok: false, error: "bad_fields" });
    expect(buildSharePayload({ moment: "eligibility_insight", values: { opportunity: "chevening" }, fields: ["email"] })).toMatchObject({ ok: false, error: "bad_fields" });
    // application status is a private result too
    expect(buildSharePayload({ moment: "application_milestone", values: { opportunity: "chevening", status: "submitted" } })).toMatchObject({ ok: false, error: "private_field_not_chosen" });
    expect(buildSharePayload({ moment: "application_milestone", values: { opportunity: "chevening", status: "submitted" }, fields: ["status"] }).ok).toBe(true);
  });

  test("values are enumerations or slugs: markup, spaces in slugs and oversized lists are refused", () => {
    const bad = (values: Record<string, unknown>, moment = "opportunity_discovery") => buildSharePayload({ moment, values });
    expect(bad({ opportunities: ["<script>alert(1)</script>"] })).toMatchObject({ ok: false, error: "bad_payload" });
    expect(bad({ opportunities: ["has space"] })).toMatchObject({ ok: false });
    expect(bad({ opportunities: ["Upper"] })).toMatchObject({ ok: false });
    expect(bad({ opportunities: [] })).toMatchObject({ ok: false });
    expect(bad({ opportunities: ["a", "b", "c", "d", "e", "f"] })).toMatchObject({ ok: false });
    expect(bad({ opportunities: "chevening" })).toMatchObject({ ok: false });
    expect(bad({ opportunities: [1] })).toMatchObject({ ok: false });
    expect(buildSharePayload({ moment: "eligibility_insight", values: { opportunity: "chevening", verdict: "certain" }, fields: ["verdict"] })).toMatchObject({ ok: false, error: "bad_payload" });
    expect(buildSharePayload({ moment: "readiness_diagnosis", values: { role: "ai-agent-engineer", band: "Genius" }, fields: ["band"] })).toMatchObject({ ok: false, error: "bad_payload" });
    expect(buildSharePayload({ moment: "learning_milestone", values: { course: "ai-fundamentals", milestone: "mastered" } })).toMatchObject({ ok: false, error: "bad_payload" });
    expect(buildSharePayload({ moment: "nope", values: {} })).toMatchObject({ ok: false, error: "bad_moment" });
    expect(buildSharePayload({ moment: "opportunity_discovery", values: {} })).toMatchObject({ ok: false, error: "bad_payload" });
    const dup = buildSharePayload({ moment: "opportunity_discovery", values: { opportunities: ["a", "a", "b"] } });
    expect(dup.ok && dup.payload.opportunities).toEqual(["a", "b"]);
  });

  test("the page resolves titles from the PUBLIC catalogue, drops unknown slugs and never echoes request text", () => {
    const v = resolveShareView("opportunity_discovery", { opportunities: ["chevening", "does-not-exist"] }, [], catalogue)!;
    expect(v.items.map((i) => i.label)).toEqual(["Chevening Scholarship"]);
    expect(v.items[0]!.href).toBe("/opportunities/chevening");
    expect(resolveShareView("opportunity_discovery", { opportunities: ["does-not-exist"] }, [], catalogue)).toBeNull();
    expect(resolveShareView("not-a-moment", {}, [], catalogue)).toBeNull();
    // extra keys planted in a stored payload are ignored by the renderer
    const planted = resolveShareView("opportunity_discovery", { opportunities: ["chevening"], email: "ada@example.com", full_name: "Ada" }, [], catalogue)!;
    expect(JSON.stringify(planted)).not.toMatch(/ada|example\.com/i);
  });

  test("a result appears on the page only when it was chosen, and is labelled as the member's own", () => {
    const hidden = resolveShareView("eligibility_insight", { opportunity: "chevening", verdict: "likely" }, [], catalogue)!;
    expect(hidden.sharedResult).toBeNull();
    const shown = resolveShareView("eligibility_insight", { opportunity: "chevening", verdict: "likely" }, ["verdict"], catalogue)!;
    expect(shown.sharedResult).toContain("likely");
    expect(shown.sharedResult).toMatch(/member's own/);
    expect(shown.basis).toMatch(/not a promise|has not verified/);
    const band = resolveShareView("readiness_diagnosis", { role: "ai-agent-engineer", band: "Building" }, ["band"], catalogue)!;
    expect(band.sharedResult).toContain("Building");
    expect(band.basis).toMatch(/not a prediction of being hired/);
    expect(resolveShareView("readiness_diagnosis", { role: "ai-agent-engineer", band: "Building" }, [], catalogue)!.sharedResult).toBeNull();
  });

  test("hostile catalogue text is data, not markup: the view model carries it verbatim for the renderer to escape, and links are slug paths", () => {
    const v = resolveShareView("application_milestone", { opportunity: "xss", status: "submitted" }, [], catalogue)!;
    expect(v.items[0]!.href).toBe("/opportunities/a%22b"); // the quote is percent-encoded, it cannot close an attribute
    expect(v.sharedResult).toBeNull(); // status not chosen
  });

  test("migration 0076 and the domain agree on the allow-list and the enums", () => {
    const sql = readFileSync("supabase/migrations/0076_referral_value_shares.sql", "utf8");
    for (const k of new Set(Object.values(ALLOWED_KEYS).flat())) expect(sql, k).toContain(`'${k}'`);
    for (const e of ["likely", "possible", "unlikely", "Ready", "Building", "Needs Evidence", "Missing Skill", "started", "completed", "in-progress", "submitted"]) expect(sql, e).toContain(`'${e}'`);
    expect(sql).toMatch(/fields <@ array\['verdict', 'band', 'status'\]/);
    expect(sql).toMatch(/partners:claim_unverified/);
  });
});
