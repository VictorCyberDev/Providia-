import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as sessions from "../../src/app/api/launch/interviews/sessions/route";
import * as session from "../../src/app/api/launch/interviews/sessions/[id]/route";
import * as answers from "../../src/app/api/launch/interviews/sessions/[id]/answers/route";
import * as complete from "../../src/app/api/launch/interviews/sessions/[id]/complete/route";
import * as progress from "../../src/app/api/launch/interviews/progress/route";
import * as profile from "../../src/app/api/launch/profile/route";
import * as dashboard from "../../src/app/api/launch/dashboard/route";
import { parseLaunchProfile } from "../../src/lib/launch/profile";
import { crossSite } from "../../src/lib/launch/http";

const ctx = { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000001" }) };
const post = (body: unknown, headers: Record<string, string> = {}) => new Request("http://localhost/api/launch/x", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const get = () => new Request("http://localhost/api/launch/x");

test.describe("launch API: nothing is reachable without a verified learner", () => {
  test("every handler answers 401 or 503 for an anonymous request and never reads or writes anything", async () => {
    const calls: Array<Promise<Response>> = [
      sessions.POST(post({ roleId: "rag-engineer" })),
      session.GET(get(), ctx),
      answers.POST(post({ questionId: "x", answer: "y" }), ctx),
      complete.POST(post({}), ctx),
      progress.GET(get()),
      profile.GET(get()),
      profile.PUT(post({ rightToWork: ["NG"] })),
      dashboard.GET(get()),
    ];
    for (const r of await Promise.all(calls)) expect([401, 503]).toContain(r.status);
  });

  test("a forged learner id in the body or query changes nothing: the id only ever comes from the verified session", async () => {
    const r = await sessions.POST(post({ roleId: "rag-engineer", userId: "00000000-0000-0000-0000-00000000dead", user_id: "x" }));
    expect([401, 503]).toContain(r.status);
  });

  test("every route file takes the learner from the session before doing anything, and every mutating route checks the request origin", () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
    const files = walk(join(process.cwd(), "src/app/api/launch")).filter((f) => f.endsWith("route.ts"));
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).toContain("learnerOnly(request)");
      expect(src.indexOf("learnerOnly(request)"), f).toBeLessThan(src.indexOf("launchDeps()") === -1 ? Infinity : src.indexOf("launchDeps()"));
      if (/export async function (POST|PUT|PATCH|DELETE)/.test(src)) expect(src, f).toContain("crossSite(request)");
      expect(src, f).toContain('export const dynamic = "force-dynamic"');
      // the learner id must never be read from the request
      expect(src, f).not.toMatch(/body\.(userId|user_id)|searchParams\.get\(["'](user|userId)/);
    }
  });

  test("cross-site writes are refused", () => {
    expect(crossSite(new Request("http://localhost/x", { method: "POST", headers: { origin: "https://evil.example", host: "localhost" } }))?.status).toBe(403);
    expect(crossSite(new Request("http://localhost/x", { method: "POST", headers: { "sec-fetch-site": "cross-site" } }))?.status).toBe(403);
    expect(crossSite(new Request("http://localhost/x", { method: "POST", headers: { origin: "http://localhost", host: "localhost" } }))).toBeNull();
    expect(crossSite(new Request("http://localhost/x", { method: "POST" }))).toBeNull();
  });
});

test.describe("launch profile validation: not said is not the same as none", () => {
  test("omitted and null mean not said; an empty list means said none", () => {
    const a = parseLaunchProfile({});
    expect(a.ok && a.value.facts).toMatchObject({ rightToWork: null, languages: null, experienceMonths: null, completedDegree: null, willingToRelocate: null });
    const b = parseLaunchProfile({ rightToWork: [], languages: [] });
    expect(b.ok && b.value.facts.rightToWork).toEqual([]);
    expect(b.ok && b.value.facts.languages).toEqual([]);
  });
  test("a valid profile is accepted and normalised", () => {
    const r = parseLaunchProfile({ rightToWork: ["NG", "NG", "GB"], languages: [{ language: "en", level: "native" }, { language: "fr" }], experienceMonths: 14, completedDegree: "undergraduate", willingToRelocate: true, workModes: ["remote", "remote"], paidOnly: true });
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect(r.value.facts.rightToWork).toEqual(["NG", "GB"]);
      expect(r.value.prefs.workModes).toEqual(["remote"]);
    }
  });
  test("bad shapes are refused, not repaired", () => {
    for (const bad of [null, "x", [], { rightToWork: ["ng"] }, { rightToWork: "NG" }, { languages: [{ language: "English" }] }, { languages: [{ language: "en" }, { language: "en" }] }, { languages: [{ language: "en", level: "wizard" }] }, { experienceMonths: -1 }, { experienceMonths: 1.5 }, { experienceMonths: 9999 }, { completedDegree: "phd" }, { willingToRelocate: "yes" }, { workModes: ["office"] }, { paidOnly: 1 }]) {
      expect(parseLaunchProfile(bad as never).ok, JSON.stringify(bad)).toBe(false);
    }
  });
});
