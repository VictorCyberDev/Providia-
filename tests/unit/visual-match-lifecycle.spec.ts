import { expect, test } from "@playwright/test";
import { visualIdentityFor, initialsOf } from "../../src/domain/visual/identity";
import { explainMatch } from "../../src/domain/match/explain";
import { deadlineFromListing } from "../../src/domain/localisation/listing-deadline";
import { formatDeadline } from "../../src/domain/localisation/deadline";
import { lifecycleOf, storedStatusFor, LIFECYCLE } from "../../src/domain/applications/lifecycle";
import { roadmapFor } from "../../src/domain/actions/roadmap";
import { completeIntent, parseIntent, INTENT_TTL_MS, type IntentEffects } from "../../src/lib/pending-intent";
import { resolveRequirements } from "../../src/domain/requirements/resolver";
import { applicationReadiness } from "../../src/domain/actions/nba";
import { app, ctxOf, opp, STUDENTS } from "./context-fixture";
import { assessMatch, intelProfileOf } from "../../src/lib/intel";
import { OPPORTUNITIES } from "../../src/data/opportunities";
import { defaultProfile } from "../../src/lib/store";

const base = { title: "Mastercard Foundation Scholars Program", provider: "Mastercard Foundation", country: "GB", fields: ["science"], funding: "full" as const };

test.describe("visual identity: provenance or fallback", () => {
  test("no visual data -> Providia fallback (never a broken or empty card)", () => {
    const v = visualIdentityFor(base);
    expect(v).toMatchObject({ kind: "fallback", initials: "MF", fundingLabel: "Fully funded", theme: "forest", byline: "Mastercard Foundation" });
  });
  test("an image needs source, licence, https and a verification date; any gap -> fallback", () => {
    const full = { heroImageUrl: "https://cdn.example.org/a.jpg", heroImageSource: "Official site", heroImageLicense: "Press use", imageVerifiedAt: "2026-10-01" };
    expect(visualIdentityFor({ ...base, visual: full })).toMatchObject({ kind: "image", credit: "Official site · Press use" });
    for (const drop of ["heroImageSource", "heroImageLicense", "imageVerifiedAt"] as const) expect(visualIdentityFor({ ...base, visual: { ...full, [drop]: undefined } }).kind).toBe("fallback");
    expect(visualIdentityFor({ ...base, visual: { ...full, heroImageUrl: "http://cdn.example.org/a.jpg" } }).kind).toBe("fallback");
    expect(visualIdentityFor({ ...base, visual: { ...full, heroImageUrl: "javascript:alert(1)" } }).kind).toBe("fallback");
  });
  test("logo priority: institution before provider; a provider logo needs a source", () => {
    expect(visualIdentityFor({ ...base, visual: { institutionLogoUrl: "https://x.org/i.png", providerLogoUrl: "https://x.org/p.png", providerLogoSource: "s", imageVerifiedAt: "2026-10-01" } }).logoUrl).toBe("https://x.org/i.png");
    expect(visualIdentityFor({ ...base, visual: { providerLogoUrl: "https://x.org/p.png", imageVerifiedAt: "2026-10-01" } }).kind).toBe("fallback");
  });
  test("institution name becomes the byline; initials skip stop words", () => {
    expect(visualIdentityFor({ ...base, visual: { institutionName: "University of Edinburgh" } }).byline).toBe("University of Edinburgh");
    expect(initialsOf("The University of Edinburgh")).toBe("UE");
    expect(initialsOf("")).toBe("P");
  });
});

test.describe("match explanation", () => {
  const f = (key: string, value: "match" | "unknown" | "mismatch" | "partial", reason: string, source: "your-profile" | "official-source" = "your-profile") => ({ key, label: key, value, reason, source });
  test("missing GPA: Promising match + a named, routed thing to add (never 'needs more info')", () => {
    const e = explainMatch({ eligibility: { state: "likely" }, fit: { band: "strong" }, score: 90, factors: [f("country", "match", "Open to Nigeria"), f("level", "match", "Undergraduate"), f("field", "match", "Biotechnology"), f("cgpa", "unknown", "Minimum 3.5")] }, { oppId: "x", country: "NG", level: "undergraduate" });
    expect(e.headline).toBe("Promising match");
    expect(e.missing).toEqual({ text: "Add your CGPA to check one academic requirement.", cta: "Add your CGPA", route: "/app/tools/cgpa?for=x" });
    expect(e.why).toMatch(/Add your CGPA/);
    expect(JSON.stringify(e)).not.toMatch(/needs more info|weight|score/i);
  });
  test("US vocabulary says GPA; everything known and high -> Strong match", () => {
    const e = explainMatch({ eligibility: { state: "eligible" }, fit: { band: "strong" }, score: 92, factors: [f("country", "match", "a"), f("cgpa", "match", "b")] }, { oppId: "x", country: "US", level: "undergraduate" });
    expect(e.headline).toBe("Strong match");
    expect(e.checks.find((c) => c.key === "cgpa")?.label).toBe("GPA");
    expect(e.missing).toBeNull();
  });
  test("not eligible says so plainly; unknowns about the listing are not the student's to fix", () => {
    expect(explainMatch({ eligibility: { state: "not-eligible" }, fit: { band: "limited" }, score: 0, factors: [f("country", "mismatch", "Not open to your country")] }, { oppId: "x", country: "NG", level: "undergraduate" }).headline).toBe("Not a fit right now");
    expect(explainMatch({ eligibility: { state: "likely" }, fit: { band: "good" }, score: 70, factors: [f("destination", "unknown", "Online", "official-source"), f("country", "match", "ok")] }, { oppId: "x", country: "NG", level: "undergraduate" }).checks.map((c) => c.key)).toEqual(["country"]);
  });
  test("runs over every real listing without throwing and always names a headline", () => {
    for (const o of OPPORTUNITIES) {
      const m = assessMatch(o, intelProfileOf({ ...defaultProfile, country: "NG", level: "undergraduate", fields: ["science"], course: "Biotechnology" }, false), "2026-11-03");
      expect(["Strong match", "Promising match", "Possible match", "Not a fit right now"]).toContain(explainMatch(m, { oppId: o.id, country: "NG", level: "undergraduate" }).headline);
    }
  });
});

test.describe("listing deadline: only unambiguous time zones are used", () => {
  test("'23:59 GMT' converts; free text never does", () => {
    expect(deadlineFromListing({ deadline: "2026-12-01", deadlineNote: "23:59 GMT" })).toEqual({ date: "2026-12-01", time: "23:59", timeZone: "Etc/GMT", zoneLabel: "GMT" });
    expect(formatDeadline(deadlineFromListing({ deadline: "2026-12-01", deadlineNote: "23:59 GMT" }), "Africa/Lagos")).toMatchObject({ primary: "Closes Dec 1 at 11:59 PM GMT", secondary: "That's Dec 2 at 12:59 AM your time." });
    for (const n of ["", "midnight PT", "5pm PDT", "Round closes 30 Sept 2026 (Adelaide time)", "23:59 IST", "25:00 GMT"]) expect(deadlineFromListing({ deadline: "2026-12-01", deadlineNote: n })).toEqual({ date: "2026-12-01" });
  });
  test("a structured deadline is honoured", () => {
    expect(deadlineFromListing({ deadline: "2026-11-18", deadlineAt: { time: "23:59", timeZone: "America/New_York", zoneLabel: "ET" } }).timeZone).toBe("America/New_York");
  });
});

test.describe("application lifecycle (mapped on read; stored states untouched)", () => {
  test("older states map safely", () => {
    expect(lifecycleOf({ status: "saved", ready: 0, total: 0 })).toBe("interested");
    expect(lifecycleOf({ status: "in-progress", ready: 2, total: 5 })).toBe("preparing");
    expect(lifecycleOf({ status: "in-progress", ready: 5, total: 5 })).toBe("ready");
    expect(lifecycleOf({ status: "in-progress", ready: 0, total: 0 })).toBe("preparing");
    expect(lifecycleOf({ status: "submitted", ready: 0, total: 0 })).toBe("applied");
    expect(lifecycleOf({ status: "decision", ready: 0, total: 0 })).toBe("result_pending");
    expect(lifecycleOf({ status: "weird-future-state", ready: 0, total: 0 })).toBe("preparing");
  });
  test("a result is never inferred, only recorded", () => {
    expect(lifecycleOf({ status: "decision", outcome: "successful", ready: 0, total: 0 })).toBe("successful");
    expect(LIFECYCLE).toHaveLength(8);
    expect(storedStatusFor("ready")).toBe("in-progress");
    expect(storedStatusFor("withdrawn")).toBe("decision");
  });
});

test.describe("roadmap", () => {
  const run = (docs: Array<{ id: string; type: string }>, a = app()) => {
    const resolved = resolveRequirements({ userContext: ctxOf(STUDENTS.usUg), opportunity: opp({ country: "XX", transcriptPolicy: { mode: "copy_accepted" } }), application: a, evidence: { documents: docs, cvExists: false } });
    return { resolved, steps: roadmapFor({ eligibilityChecked: true, eligible: true, resolved, appStatus: a.status }) };
  };
  test("six steps, one current, in order", () => {
    const { steps } = run([]);
    expect(steps.map((s) => s.id)).toEqual(["eligibility", "documents", "materials", "references", "apply", "submitted"]);
    expect(steps.filter((s) => s.state === "current")).toHaveLength(1);
    expect(steps[0]!.state).toBe("done");
    expect(steps[1]!.state).toBe("current");
  });
  test("progress moves the current step", () => {
    const { steps } = run([{ id: "t", type: "transcript" }]);
    expect(steps[1]!.state).toBe("done");
    expect(steps[2]!.state).toBe("current");
  });
  test("submitted application: apply and submitted are done", () => {
    const { steps } = run([], app({ status: "submitted" }));
    expect(steps.slice(-2).every((s) => s.state === "done")).toBe(true);
  });
  test("readiness counts only required scholarship-stage items", () => {
    const { resolved } = run([]);
    const r = applicationReadiness(resolved);
    expect(r.total).toBe(resolved.filter((x) => x.requirement.required && x.requirement.scope === "scholarship" && x.status !== "not_applicable").length);
  });
});

test.describe("save through sign-up: pending intent", () => {
  const fx = (over: Partial<IntentEffects> = {}): IntentEffects & { log: string[] } => {
    const log: string[] = [];
    const saved = new Set<string>();
    return { log, isSaved: (id) => saved.has(id), exists: (id) => id !== "gone", save: (id) => (saved.add(id), void log.push(`save:${id}`)), start: (id) => (log.push(`start:${id}`), "app9"), ...over };
  };
  const i = (o: Partial<{ kind: "save" | "start"; oppId: string; next: string }> = {}) => ({ kind: "save" as const, oppId: "cw", next: "/app/s/cw", at: Date.now(), ...o });
  test("save is completed and the person returns to the opportunity", () => {
    const f = fx();
    expect(completeIntent(i(), f)).toEqual({ href: "/app/s/cw", saved: true, started: false });
    expect(f.log).toEqual(["save:cw"]);
  });
  test("start saves, starts and goes to the application", () => {
    const f = fx();
    expect(completeIntent(i({ kind: "start" }), f)).toEqual({ href: "/app/applications/app9", saved: true, started: true });
    expect(f.log).toEqual(["save:cw", "start:cw"]);
  });
  test("already saved: no duplicate save (toggle would un-save it)", () => {
    const f = fx({ isSaved: () => true });
    expect(completeIntent(i(), f).saved).toBe(false);
    expect(f.log).toEqual([]);
  });
  test("an opportunity that no longer exists degrades to Scholarships", () => {
    expect(completeIntent(i({ oppId: "gone" }), fx())).toEqual({ href: "/app/explore", saved: false, started: false });
  });
  test("expired, malformed or hostile intents are ignored", () => {
    const now = 1_000_000_000_000;
    const ok = JSON.stringify({ kind: "save", oppId: "cw", next: "/app/s/cw", at: now - 1000 });
    expect(parseIntent(ok, now)?.oppId).toBe("cw");
    expect(parseIntent(JSON.stringify({ kind: "save", oppId: "cw", next: "/x", at: now - INTENT_TTL_MS - 1 }), now)).toBeNull();
    expect(parseIntent("not json", now)).toBeNull();
    expect(parseIntent(JSON.stringify({ kind: "delete", oppId: "cw", at: now }), now)).toBeNull();
    expect(parseIntent(JSON.stringify({ kind: "save", oppId: "cw", next: "//evil.example", at: now }), now)?.next).toBe("/app");
    expect(parseIntent(JSON.stringify({ kind: "save", oppId: "cw", next: "https://evil.example", at: now }), now)?.next).toBe("/app");
  });
});
