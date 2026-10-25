import { expect, test } from "@playwright/test";
import { z } from "zod";
import { businessCode, statusForCode } from "../../src/lib/partners/rpc";
import { failure, readBody, sameOriginOk } from "../../src/lib/partners/http";
import * as links from "../../src/app/api/partners/referral/links/route";
import * as share from "../../src/app/api/partners/referral/share/route";
import * as network from "../../src/app/api/partners/referral/network/route";
import * as ambassadors from "../../src/app/api/partners/ambassadors/route";
import * as ambassadorLinks from "../../src/app/api/partners/ambassadors/links/route";
import * as adminAmbassadors from "../../src/app/api/partners/admin/ambassadors/route";
import * as adminReferrals from "../../src/app/api/partners/admin/referrals/route";
import * as adminOutreach from "../../src/app/api/partners/admin/outreach/route";
import * as adminWidgets from "../../src/app/api/partners/admin/widgets/route";
import * as cron from "../../src/app/api/partners/cron/[job]/route";
import * as snippet from "../../src/app/api/embed/v1/snippet/route";

const SITE = "http://localhost:3000";
const post = (path: string, body: unknown = {}, headers: Record<string, string> = {}) => new Request(`${SITE}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

test.describe("API plumbing", () => {
  test("a cookie-authenticated write must come from our own origin; a bearer token is enough on its own", () => {
    const req = (h: Record<string, string>) => new Request(`${SITE}/api/x`, { method: "POST", headers: h });
    expect(sameOriginOk(req({ authorization: "Bearer abc.def" }), SITE)).toBe(true);
    expect(sameOriginOk(req({ origin: SITE }), SITE)).toBe(true);
    expect(sameOriginOk(req({ origin: "https://evil.example" }), SITE)).toBe(false);
    expect(sameOriginOk(req({ origin: "null" }), SITE)).toBe(false);
    expect(sameOriginOk(req({ "sec-fetch-site": "same-origin" }), SITE)).toBe(true);
    expect(sameOriginOk(req({ "sec-fetch-site": "cross-site" }), SITE)).toBe(false);
    expect(sameOriginOk(req({}), SITE)).toBe(false);
    expect(sameOriginOk(req({ authorization: "Basic abc" }), SITE)).toBe(false);
  });

  test("bodies are bounded, parsed and validated with paths only in errors", async () => {
    const schema = z.object({ n: z.number() }).strict();
    expect(await readBody(post("/x", { n: 1 }), schema)).toEqual({ ok: true, data: { n: 1 } });
    const big = await readBody(post("/x", { n: 1, pad: "x".repeat(20_000) }), schema, 1_000);
    expect(big.ok === false && big.response.status).toBe(413);
    const bad = await readBody(new Request(`${SITE}/x`, { method: "POST", body: "{not json" }), schema);
    expect(bad.ok === false && bad.response.status).toBe(400);
    const invalid = await readBody(post("/x", { n: "secret-value-123", extra: 1 }), schema);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.response.status).toBe(422);
      const text = await invalid.response.text();
      expect(text).not.toContain("secret-value-123"); // submitted values are never echoed
      expect(text).toContain('"path"');
    }
  });

  test("SQL business errors map to stable codes; anything else is a generic 500 that leaks nothing", async () => {
    expect(businessCode(new Error("partners:not_found"))).toBe("not_found");
    expect(businessCode(new Error("growth:outreach_not_approved"))).toBe("outreach_not_approved");
    expect(businessCode(new Error("duplicate key value violates unique constraint \"x\""))).toBeNull();
    expect(statusForCode("not_found")).toBe(404);
    expect(statusForCode("bad_transition")).toBe(409);
    expect(statusForCode("link_cap")).toBe(429);
    expect(statusForCode("outreach_not_approved")).toBe(422);
    const r = failure(new Error("password authentication failed for user postgres at 10.0.0.5"));
    expect(r.status).toBe(500);
    expect(await r.text()).not.toMatch(/postgres|10\.0\.0\.5|password/);
    expect((await failure(new Error("partners:claim_unverified")).json()).error).toBe("claim_unverified");
  });
});

test.describe("routes: nothing is reachable without the backend, a session or the admin check", () => {
  test("with accounts unavailable every signed-in route answers 503, not a stack trace", async () => {
    const cases: Array<[string, () => Promise<Response>]> = [
      ["links", () => links.POST(post("/api/partners/referral/links"))],
      ["share", () => share.POST(post("/api/partners/referral/share", { moment: "opportunity_discovery", values: { opportunities: ["a"] } }))],
      ["share delete", () => share.DELETE(post("/api/partners/referral/share", { token: "a".repeat(20) }))],
      ["network", () => network.POST(post("/api/partners/referral/network"))],
      ["ambassadors get", () => ambassadors.GET(new Request(`${SITE}/api/partners/ambassadors`))],
      ["ambassadors post", () => ambassadors.POST(post("/api/partners/ambassadors", { institution: "University of Lagos" }))],
      ["ambassadors patch", () => ambassadors.PATCH(post("/api/partners/ambassadors", { status: "active" }))],
      ["ambassador links", () => ambassadorLinks.POST(post("/api/partners/ambassadors/links", { campaign: "x" }))],
      ["admin ambassadors", () => adminAmbassadors.GET(new Request(`${SITE}/api/partners/admin/ambassadors`))],
      ["admin referrals", () => adminReferrals.GET(new Request(`${SITE}/api/partners/admin/referrals`))],
      ["admin outreach", () => adminOutreach.GET(new Request(`${SITE}/api/partners/admin/outreach`))],
      ["admin outreach post", () => adminOutreach.POST(post("/api/partners/admin/outreach", { action: "reject", id: "123e4567-e89b-42d3-a456-426614174000" }))],
      ["admin widgets", () => adminWidgets.GET(new Request(`${SITE}/api/partners/admin/widgets`))],
    ];
    for (const [name, run] of cases) {
      const res = await run();
      expect(res.status, name).toBe(503);
      expect(res.headers.get("cache-control"), name).toMatch(/no-store/);
      expect(await res.text(), name).not.toMatch(/at \w+ \(|stack|SUPABASE/i);
    }
  });

  test("the cron job answers 404 to anyone without the secret, and to unknown jobs", async () => {
    process.env.CRON_SECRET = "s".repeat(32);
    try {
      const ctx = (job: string) => ({ params: Promise.resolve({ job }) });
      expect((await cron.POST(post("/api/partners/cron/evaluate"), ctx("evaluate"))).status).toBe(404);
      expect((await cron.POST(post("/api/partners/cron/evaluate", {}, { authorization: "Bearer wrong" }), ctx("evaluate"))).status).toBe(404);
      expect((await cron.POST(post("/api/partners/cron/other", {}, { authorization: `Bearer ${"s".repeat(32)}` }), ctx("other"))).status).toBe(404);
      expect((await cron.POST(post("/api/partners/cron/evaluate", {}, { authorization: `Bearer ${"s".repeat(32)}` }), ctx("evaluate"))).status).toBe(503); // authorised, but accounts are not configured here
    } finally {
      delete process.env.CRON_SECRET;
    }
    const noSecret = await cron.POST(post("/api/partners/cron/evaluate", {}, { authorization: "Bearer " }), { params: Promise.resolve({ job: "evaluate" }) });
    expect(noSecret.status).toBe(404);
  });

  test("routes export only the verbs they document", () => {
    const verbs = (m: object) => Object.keys(m).filter((k) => /^[A-Z]+$/.test(k)).sort();
    expect(verbs(links)).toEqual(["POST"]);
    expect(verbs(share)).toEqual(["DELETE", "POST"]);
    expect(verbs(network)).toEqual(["POST"]);
    expect(verbs(ambassadors)).toEqual(["GET", "PATCH", "POST"]);
    expect(verbs(ambassadorLinks)).toEqual(["POST"]);
    expect(verbs(adminAmbassadors)).toEqual(["GET", "POST"]);
    expect(verbs(adminReferrals)).toEqual(["GET", "POST"]);
    expect(verbs(adminOutreach)).toEqual(["GET", "POST"]);
    expect(verbs(adminWidgets)).toEqual(["GET", "POST"]);
    expect(verbs(snippet)).toEqual(["GET"]);
  });
});

test.describe("snippet API", () => {
  test("returns the iframe snippet and, on request, the resizer tag; unknown widgets are 404", async () => {
    const ok = await snippet.GET(new Request(`${SITE}/api/embed/v1/snippet?widget=funding&key=pk_abcdefgh1234&resize=1&height=600`));
    const j = await ok.json();
    expect(ok.status).toBe(200);
    expect(j.iframe).toContain("/embed/v1/funding?key=pk_abcdefgh1234&amp;resize=1");
    expect(j.iframe).toContain('height="600"');
    expect(j.script).toContain("/embed/v1/embed.js");
    expect(ok.headers.get("set-cookie")).toBeNull();
    const plain = await (await snippet.GET(new Request(`${SITE}/api/embed/v1/snippet?widget=roadmap`))).json();
    expect(plain.script).toBeNull();
    const bad = await snippet.GET(new Request(`${SITE}/api/embed/v1/snippet?widget=<script>`));
    expect(bad.status).toBe(404);
    expect(await bad.text()).not.toContain("<script>");
    const xss = await (await snippet.GET(new Request(`${SITE}/api/embed/v1/snippet?widget=opportunities&key=${encodeURIComponent('"><script>x</script>')}`))).json();
    expect(xss.iframe).not.toContain("<script>");
  });
});
