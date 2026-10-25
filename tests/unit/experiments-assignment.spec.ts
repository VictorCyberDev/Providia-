import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  BUCKETS,
  assign,
  assignAll,
  exposureKey,
  layerBucket,
  matchPopulation,
  murmur3,
  overlappingInLayer,
  pickVariant,
  subjectId,
  variantBucket,
  type AssignableExperiment,
} from "../../src/domain/experiments/assignment";
import { chiSquareSf } from "../../src/domain/experiments/stats";
import { ANON_COOKIE, contextFromHeaders, hashSubject, mintAnonId, readCookie, resolveSubject, validAnonId } from "../../src/lib/experiments/subject";
import { assignFromConfig, mapConfig, type RunningConfig } from "../../src/lib/experiments/assign";

const exp = (over: Partial<AssignableExperiment> = {}): AssignableExperiment => ({
  key: "exp-cta-label",
  salt: "salt-abcdef12",
  status: "running",
  unit: "anonymous",
  layer: { key: "layer-landing", start: 0, end: BUCKETS },
  variants: [
    { key: "control", weight: 1, isControl: true },
    { key: "benefit", weight: 1 },
  ],
  ...over,
});

const subjects = (n: number, prefix = "a:") => Array.from({ length: n }, (_, i) => `${prefix}${(i * 2654435761 + 12345).toString(16)}-${i}`);

test.describe("experiments: deterministic assignment", () => {
  test("murmur3 matches the published reference vectors", () => {
    expect(murmur3("")).toBe(0);
    expect(murmur3("a")).toBe(0x3c2569b2);
    expect(murmur3("abc")).toBe(0xb3dd93fa);
    expect(murmur3("hello")).toBe(0x248bfa47);
    expect(murmur3("The quick brown fox jumps over the lazy dog")).toBe(0x2e4ff723);
    expect(murmur3("héllo ✓")).toBe(murmur3("héllo ✓")); // UTF-8 safe, stable
  });

  test("same subject, same experiment, same answer, every time (deterministic and sticky)", () => {
    const e = exp();
    let drift = 0;
    let notEnrolled = 0;
    for (const s of subjects(500)) {
      const first = assign(e, s);
      for (let i = 0; i < 3; i++) if (JSON.stringify(assign(e, s)) !== JSON.stringify(first)) drift++;
      if (!first.enrolled) notEnrolled++;
    }
    expect(drift).toBe(0);
    expect(notEnrolled).toBe(0);
  });

  test("stickiness survives everything that is not part of the frozen definition (status label of other experiments, request order, context noise)", () => {
    const e = exp();
    const s = "a:" + mintAnonId();
    const base = assign(e, s, { country: "ng", device: "mobile", signedIn: false });
    expect(assign(e, s, { country: "gb", device: "desktop", signedIn: true }).variant).toBe(base.variant); // no population => context cannot move a subject
    const others = [exp({ key: "exp-other", salt: "salt-other001" }), e];
    expect(assignAll(others, s)["exp-cta-label"]).toEqual(assign(e, s));
    expect(assignAll([...others].reverse(), s)["exp-cta-label"]).toEqual(assign(e, s));
  });

  test("changing the salt or the key reshuffles (so a new experiment is independent of an old one)", () => {
    const subs = subjects(2000);
    const a = subs.map((s) => assign(exp(), s).variant);
    const b = subs.map((s) => assign(exp({ salt: "salt-different" }), s).variant);
    const c = subs.map((s) => assign(exp({ key: "exp-other-key" }), s).variant);
    const same = (x: Array<string | null>, y: Array<string | null>) => x.filter((v, i) => v === y[i]).length / x.length;
    // independent 50/50 splits agree about half the time, not (almost) always
    expect(same(a, b)).toBeGreaterThan(0.44);
    expect(same(a, b)).toBeLessThan(0.56);
    expect(same(a, c)).toBeGreaterThan(0.44);
    expect(same(a, c)).toBeLessThan(0.56);
  });

  test("balance: a 50/50 split of 100,000 subjects passes a chi-square test (and so does 70/20/10)", () => {
    const subs = subjects(100_000);
    const counts: Record<string, number> = { control: 0, benefit: 0 };
    for (const s of subs) counts[assign(exp(), s).variant!]!++;
    const chi = [counts.control!, counts.benefit!].reduce((t, o) => t + (o - 50_000) ** 2 / 50_000, 0);
    expect(chiSquareSf(chi, 1)).toBeGreaterThan(0.001);
    expect(Math.abs(counts.control! - 50_000)).toBeLessThan(900);

    const three = exp({ variants: [{ key: "control", weight: 7, isControl: true }, { key: "b", weight: 2 }, { key: "c", weight: 1 }] });
    const c3: Record<string, number> = { control: 0, b: 0, c: 0 };
    for (const s of subs) c3[assign(three, s).variant!]!++;
    const exp3 = { control: 70_000, b: 20_000, c: 10_000 };
    const chi3 = Object.entries(exp3).reduce((t, [k, e]) => t + (c3[k]! - e) ** 2 / e, 0);
    expect(chiSquareSf(chi3, 2)).toBeGreaterThan(0.001);
  });

  test("pickVariant covers the whole bucket range and respects weights exactly at the edges", () => {
    const v = [{ key: "a", weight: 1 }, { key: "b", weight: 3 }];
    expect(pickVariant(v, 0)).toBe("a");
    expect(pickVariant(v, 2499)).toBe("a");
    expect(pickVariant(v, 2500)).toBe("b");
    expect(pickVariant(v, BUCKETS - 1)).toBe("b");
  });

  test("namespaced subjects: an anonymous id can never collide with a user id", () => {
    expect(subjectId("user", "abc")).not.toBe(subjectId("anonymous", "abc"));
    expect(assign(exp(), subjectId("user", "same")).bucket).not.toBe(assign(exp(), subjectId("anonymous", "same")).bucket);
  });

  test("the assignment module is SSR-safe: no randomness, clock, storage or DOM", () => {
    const src = readFileSync("src/domain/experiments/assignment.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    for (const banned of ["Math.random", "Date.now", "new Date", "localStorage", "sessionStorage", "document.", "window.", "navigator", "crypto.randomUUID", "cookies("]) {
      expect(src, banned).not.toContain(banned);
    }
  });

  test("not running, no subject: nobody is enrolled and the default experience is rendered", () => {
    expect(assign(exp({ status: "planned" }), "a:x")).toMatchObject({ enrolled: false, variant: null, reason: "not_running" });
    expect(assign(exp({ status: "stopped" }), "a:x")).toMatchObject({ enrolled: false, variant: null });
    expect(assign(exp({ status: "completed" }), "a:x")).toMatchObject({ enrolled: false, variant: null });
    expect(assign(exp(), null)).toMatchObject({ enrolled: false, variant: null, reason: "no_subject" });
    expect(assign(exp(), "")).toMatchObject({ enrolled: false, reason: "no_subject" });
  });
});

test.describe("experiments: mutually exclusive layers", () => {
  const a = exp({ key: "exp-a", salt: "salt-aaaaaaaa", layer: { key: "layer-x", start: 0, end: 5000 } });
  const b = exp({ key: "exp-b", salt: "salt-bbbbbbbb", layer: { key: "layer-x", start: 5000, end: 10_000 } });

  test("a subject is never enrolled in two experiments of one layer, and the layer is fully used by a 0-5000 / 5000-10000 split", () => {
    let inA = 0;
    let inB = 0;
    let both = 0;
    let neither = 0;
    for (const s of subjects(40_000)) {
      const r = assignAll([a, b], s);
      if (r["exp-a"]!.enrolled && r["exp-b"]!.enrolled) both++;
      if (!r["exp-a"]!.enrolled && !r["exp-b"]!.enrolled) neither++;
      if (r["exp-a"]!.enrolled) inA++;
      if (r["exp-b"]!.enrolled) inB++;
    }
    expect(both).toBe(0);
    expect(neither).toBe(0);
    expect(Math.abs(inA - 20_000)).toBeLessThan(600);
    expect(Math.abs(inB - 20_000)).toBeLessThan(600);
  });

  test("traffic share follows the range width", () => {
    const quarter = exp({ layer: { key: "layer-q", start: 2000, end: 4500 } });
    let n = 0;
    const subs = subjects(40_000);
    for (const s of subs) if (assign(quarter, s).enrolled) n++;
    expect(Math.abs(n / subs.length - 0.25)).toBeLessThan(0.012);
  });

  test("enrolment inside the range does not skew the variant split (independent hashes)", () => {
    const narrow = exp({ layer: { key: "layer-n", start: 0, end: 1000 } });
    const counts: Record<string, number> = { control: 0, benefit: 0 };
    for (const s of subjects(200_000)) {
      const r = assign(narrow, s);
      if (r.enrolled) counts[r.variant!]!++;
    }
    const total = counts.control! + counts.benefit!;
    const chi = [counts.control!, counts.benefit!].reduce((t, o) => t + (o - total / 2) ** 2 / (total / 2), 0);
    expect(total).toBeGreaterThan(15_000);
    expect(chiSquareSf(chi, 1)).toBeGreaterThan(0.001);
  });

  test("different layers are independent of each other", () => {
    const l1 = exp({ key: "exp-l1", layer: { key: "layer-1", start: 0, end: 5000 } });
    const l2 = exp({ key: "exp-l2", layer: { key: "layer-2", start: 0, end: 5000 } });
    let both = 0;
    const subs = subjects(40_000);
    for (const s of subs) if (assign(l1, s).enrolled && assign(l2, s).enrolled) both++;
    expect(Math.abs(both / subs.length - 0.25)).toBeLessThan(0.012);
  });

  test("overlappingInLayer finds overlaps only inside the same layer, and treats touching ranges as disjoint", () => {
    const cand = { key: "n", layerKey: "L", start: 4000, end: 6000 };
    expect(overlappingInLayer(cand, [{ key: "a", layerKey: "L", start: 0, end: 5000 }, { key: "b", layerKey: "L", start: 6000, end: 7000 }, { key: "c", layerKey: "M", start: 0, end: 10_000 }])).toEqual(["a"]);
    expect(overlappingInLayer({ key: "n", layerKey: "L", start: 5000, end: 6000 }, [{ key: "a", layerKey: "L", start: 0, end: 5000 }])).toEqual([]);
    expect(overlappingInLayer({ key: "n", layerKey: "L", start: 0, end: 10 }, [{ key: "n", layerKey: "L", start: 0, end: 10 }])).toEqual([]); // itself
  });

  test("layer and variant buckets use different hash namespaces", () => {
    const s = "a:fixed-subject";
    expect(layerBucket("layer-x", "layer-x", s)).not.toBe(variantBucket("layer-x", "layer-x", s));
  });
});

test.describe("experiments: population (unknown stays unknown)", () => {
  test("a restricted population never guesses a missing context value", () => {
    expect(matchPopulation({ countries: ["ng", "gh"] }, { country: "NG" })).toBe("match");
    expect(matchPopulation({ countries: ["ng"] }, { country: "gb" })).toBe("no_match");
    expect(matchPopulation({ countries: ["ng"] }, {})).toBe("unknown");
    expect(matchPopulation({ devices: ["mobile"] }, { device: "desktop" })).toBe("no_match");
    expect(matchPopulation({ devices: ["mobile"] }, { device: null })).toBe("unknown");
    expect(matchPopulation({ auth: "signed_out" }, { signedIn: false })).toBe("match");
    expect(matchPopulation({ auth: "signed_out" }, { signedIn: true })).toBe("no_match");
    expect(matchPopulation({ auth: "signed_in" }, {})).toBe("unknown");
    expect(matchPopulation({ auth: "any" }, {})).toBe("match");
    expect(matchPopulation(undefined, {})).toBe("match");
    expect(matchPopulation({}, {})).toBe("match");
  });

  test("assign respects the population and reports why nobody was enrolled", () => {
    const e = exp({ population: { countries: ["ng"] } });
    expect(assign(e, "a:x", { country: "ng" }).enrolled).toBe(true);
    expect(assign(e, "a:x", { country: "gb" })).toMatchObject({ enrolled: false, reason: "not_in_population" });
    expect(assign(e, "a:x", {})).toMatchObject({ enrolled: false, reason: "unknown_context" });
  });
});

test.describe("experiments: server-side subject, context and exposure", () => {
  const cookie = (id: string) => `theme=dark; ${ANON_COOKIE}=${id}; pv_country=NG`;

  test("cookies parse safely; ids are validated; no localStorage anywhere in the lib", () => {
    const id = mintAnonId();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(validAnonId(id)).toBe(true);
    expect(validAnonId("short")).toBe(false);
    expect(validAnonId("../../etc/passwd/../../xxxxxxxx")).toBe(false);
    expect(readCookie(cookie(id), ANON_COOKIE)).toBe(id);
    expect(readCookie(null, ANON_COOKIE)).toBeNull();
    expect(readCookie("pv_xid=%E0%A4%A", ANON_COOKIE)).toBeNull();
    const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    for (const f of ["subject.ts", "assign.ts", "public.ts"]) expect(code(`src/lib/experiments/${f}`)).not.toMatch(/localStorage|sessionStorage/);
    expect(code("src/components/experiments/ExposureBeacon.tsx")).not.toMatch(/localStorage|sessionStorage/);
  });

  test("resolveSubject uses the unit's own id and never guesses the other", () => {
    const id = mintAnonId();
    expect(resolveSubject("anonymous", { cookieHeader: cookie(id), userId: "user-1" })).toBe(`a:${id}`);
    expect(resolveSubject("user", { cookieHeader: cookie(id), userId: "user-1" })).toBe("u:user-1");
    expect(resolveSubject("user", { cookieHeader: cookie(id) })).toBeNull();
    expect(resolveSubject("anonymous", { userId: "user-1" })).toBeNull();
    expect(resolveSubject("anonymous", { cookieHeader: `${ANON_COOKIE}=bad` })).toBeNull();
  });

  test("context comes from headers; an unknown country or device stays unknown", () => {
    const h = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });
    expect(contextFromHeaders(h({ "x-vercel-ip-country": "NG", "user-agent": "Mozilla/5.0 (iPhone) Mobile" }), false)).toEqual({ country: "ng", device: "mobile", signedIn: false });
    expect(contextFromHeaders(h({ cookie: "pv_country=GB" }), true).country).toBe("gb");
    expect(contextFromHeaders(h({}), null)).toEqual({ country: null, device: null, signedIn: null });
    expect(contextFromHeaders(h({ "x-vercel-ip-country": "../" }), null).country).toBeNull();
  });

  test("hashSubject is stable, salted per experiment, and never contains the subject", () => {
    expect(hashSubject("s1", "a:xyz")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSubject("s1", "a:xyz")).toBe(hashSubject("s1", "a:xyz"));
    expect(hashSubject("s1", "a:xyz")).not.toBe(hashSubject("s2", "a:xyz"));
    expect(hashSubject("s1", "a:xyz")).not.toContain("xyz");
    expect(exposureKey("exp", "a:x")).toBe("exp|a:x");
  });

  test("assignFromConfig: the render path and the exposure path agree, and exposure carries only a hash", () => {
    const config: RunningConfig = mapConfig({
      experiments: [{ key: "exp-cta-label", status: "running", salt: "salt-abcdef12", unit: "anonymous", surface: "copy.cta_label", layer: { key: "layer-landing", start: 0, end: 10_000 },
        variants: [{ key: "control", weight: 1, isControl: true }, { key: "benefit", weight: 1, isControl: false }], population: {} }],
    });
    const id = mintAnonId();
    const req = { headers: { get: (k: string) => (k.toLowerCase() === "cookie" ? cookie(id) : null) } };
    const a = assignFromConfig(config, "exp-cta-label", req, null);
    const b = assignFromConfig(config, "exp-cta-label", req, null);
    expect(a).toEqual(b);
    expect(a.enrolled).toBe(true);
    expect(a.subjectHash).toBe(hashSubject("salt-abcdef12", `a:${id}`));
    expect(JSON.stringify(a)).not.toContain(id);
    expect(a.variant).toBe(assign(config.experiments[0]!, `a:${id}`).variant);
    expect(assignFromConfig(config, "exp-missing", req, null)).toMatchObject({ enrolled: false, variant: null });
    expect(assignFromConfig(config, "exp-cta-label", { headers: { get: () => null } }, null)).toMatchObject({ enrolled: false, reason: "no_subject" });
  });
});
