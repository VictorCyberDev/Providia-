import { expect, test } from "@playwright/test";
import { evidenceUrlProblem, createWindowLimiter, LIMITS, parseCorrection, receiveCorrection, type CorrectionStore } from "../../src/lib/sources/corrections";
import { escapeHtml, handleCorrectionRequest, MAX_BODY } from "../../src/lib/sources/corrections-http";

/** A store that records every call. `submit` is the ONLY write the intake has: there is no way to apply or edit through it. */
function fakeStore(over: Partial<CorrectionStore> & { providers?: Record<string, string>; cycles?: Record<string, string> } = {}) {
  const calls: Array<{ fn: string; args: unknown }> = [];
  const providers = over.providers ?? { "alpha-trust": "provider:alpha-trust", "beta-council": "provider:beta-council" };
  // listing -> owning provider id: the real SQL function refuses a listing of another provider
  const cycles = over.cycles ?? { "cycle:alpha-1": "provider:alpha-trust", "cycle:beta-1": "provider:beta-council" };
  const open: Array<{ providerId: string; cycleId: string | null; fact: string; claimed: unknown }> = [];
  const store: CorrectionStore = {
    async providerIdBySlug(slug) { calls.push({ fn: "providerIdBySlug", args: slug }); return providers[slug] ?? null; },
    async recentCountForProvider(id, since) { calls.push({ fn: "recentCount", args: [id, since] }); return over.recentCountForProvider ? over.recentCountForProvider(id, since) : 0; },
    async openClaims(providerId, cycleId, fact) { calls.push({ fn: "openClaims", args: [providerId, cycleId, fact] }); return open.filter((o) => o.providerId === providerId && o.cycleId === cycleId && o.fact === fact).map((o) => o.claimed); },
    async submit(a) {
      calls.push({ fn: "submit", args: a });
      if (a.cycleId && cycles[a.cycleId] !== a.providerId) throw new Error(`cycle ${a.cycleId} does not belong to provider ${a.providerId}`);
      open.push({ providerId: a.providerId, cycleId: a.cycleId, fact: a.fact, claimed: a.claimed });
    },
  };
  return { store, calls };
}

const allow = { allow: () => true };
const good = { provider: "alpha-trust", fact: "deadline", claimed: "2026-12-15", evidenceUrl: "https://alpha.example.org/news/extension", note: "Extended by two weeks." };
const ok = (body: unknown, store = fakeStore().store, ip: string | null = "198.51.100.7", limiter: { allow(k: string): boolean } = allow) => receiveCorrection(body, ip, { store, ipLimiter: limiter });

test.describe("correction intake: validation", () => {
  test("a good claim is stored as a claim, with its evidence URL, and nothing else happens", async () => {
    const { store, calls } = fakeStore();
    const r = await ok(good, store);
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ ok: true, received: true });
    const submit = calls.filter((c) => c.fn === "submit");
    expect(submit).toHaveLength(1);
    expect(submit[0].args).toEqual({ providerId: "provider:alpha-trust", cycleId: null, fact: "deadline", claimed: "2026-12-15", evidenceUrl: "https://alpha.example.org/news/extension", note: "Extended by two weeks." });
  });

  test("the response carries no identifier of the stored record", async () => {
    const r = await ok(good);
    expect(JSON.stringify(r.body)).not.toMatch(/id|reference|ticket/i);
  });

  test("unknown fields, missing fields and wrong types are refused (strict, no mass assignment)", async () => {
    for (const body of [{ ...good, state: "accepted" }, { ...good, provider_id: "provider:x" }, { ...good, decided_by: "me" }, { provider: "alpha-trust" }, { ...good, fact: "colour" }, { ...good, claimed: "" }, { ...good, claimed: 12 }, "string", null, [], { ...good, provider: "Alpha Trust" }, { ...good, provider: "../x" }, { ...good, cycle: "provider:alpha" }]) {
      const r = await ok(body);
      expect(r.status, JSON.stringify(body)).toBe(400);
    }
  });

  test("errors name the field and the problem, never the submitted value", async () => {
    const r = await ok({ ...good, claimed: "31 December" });
    expect(r.status).toBe(400);
    const text = JSON.stringify(r.body);
    expect(text).toContain("claimed");
    expect(text).not.toContain("31 December");
    const long = await ok({ ...good, note: "x".repeat(2000) });
    expect(long.status).toBe(400);
    expect(JSON.stringify(long.body)).toContain("note");
    expect(JSON.stringify(long.body)).not.toContain("xxxxxxxx");
  });

  test("a deadline must be a real calendar date; status must be open or closed; links must be https", async () => {
    for (const claimed of ["2026-02-30", "15/12/2026", "2026-12-15T10:00:00Z", "tomorrow"]) expect((await ok({ ...good, claimed })).status, claimed).toBe(400);
    expect((await ok({ ...good, fact: "status", claimed: "maybe" })).status).toBe(400);
    expect((await ok({ ...good, fact: "status", claimed: "closed" })).status).toBe(201);
    expect((await ok({ ...good, fact: "application_url", claimed: "http://x.example.org/apply" })).status).toBe(400);
    expect((await ok({ ...good, fact: "application_url", claimed: "https://apply.example.org/now" })).status).toBe(201);
    expect((await ok({ ...good, fact: "funding", claimed: "Full tuition plus a stipend" })).status).toBe(201);
  });

  test("evidence URLs: https only, public hosts only, no credentials, no ports, no IP literals, length-capped", () => {
    for (const bad of ["http://x.example.org", "javascript:alert(1)", "ftp://x.example.org", "https://user:pw@x.example.org", "https://x.example.org:8443/a", "https://localhost/a", "https://intranet/a", "https://10.0.0.1/a", "https://127.0.0.1/a", "https://[::1]/a", "https://169.254.169.254/latest", "https://printer.local/a", "https://x.internal/a", "not a url", `https://x.example.org/${"a".repeat(LIMITS.urlMax)}`]) {
      expect(evidenceUrlProblem(bad), bad).not.toBeNull();
    }
    expect(evidenceUrlProblem("https://www.example.org/news?a=1#top")).toBeNull();
  });

  test("evidence is optional; a note is optional and capped", () => {
    expect(parseCorrection({ provider: "alpha-trust", fact: "provider", claimed: "Alpha Foundation" }).ok).toBe(true);
    expect(parseCorrection({ ...good, note: "n".repeat(LIMITS.noteMax + 1) }).ok).toBe(false);
  });
});

test.describe("correction intake: abuse controls", () => {
  test("a filled honeypot is answered like a success and stores nothing", async () => {
    const { store, calls } = fakeStore();
    const r = await ok({ ...good, website: "http://spam.example" }, store);
    expect(r.status).toBe(202);
    expect(calls).toHaveLength(0);
  });

  test("per-client rate limit: the sixth claim in an hour is refused with Retry-After", async () => {
    const t = { now: 0 };
    const limiter = createWindowLimiter(LIMITS.perIpPerHour, 3_600_000, () => t.now);
    const { store } = fakeStore();
    for (let i = 0; i < LIMITS.perIpPerHour; i++) expect((await ok({ ...good, claimed: `2026-12-${10 + i}` }, store, "203.0.113.9", limiter)).status).toBe(201);
    const blocked = await ok({ ...good, claimed: "2026-12-30" }, store, "203.0.113.9", limiter);
    expect(blocked.status).toBe(429);
    expect(blocked.headers?.["Retry-After"]).toBeTruthy();
    // another client is unaffected, and the window slides
    expect((await ok(good, store, "203.0.113.10", limiter)).status).toBe(201);
    t.now = 3_600_001;
    expect((await ok({ ...good, claimed: "2026-12-31" }, store, "203.0.113.9", limiter)).status).toBe(201);
  });

  test("per-provider cap shared across clients (database count)", async () => {
    const { store, calls } = fakeStore({ recentCountForProvider: async () => LIMITS.perProviderPerHour });
    const r = await ok(good, store);
    expect(r.status).toBe(429);
    expect(calls.some((c) => c.fn === "submit")).toBe(false);
  });

  test("the same open claim sent twice is acknowledged once and stored once", async () => {
    const { store, calls } = fakeStore();
    expect((await ok(good, store)).status).toBe(201);
    const again = await ok(good, store);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ duplicate: true });
    expect(calls.filter((c) => c.fn === "submit")).toHaveLength(1);
  });

  test("a request with no client address shares one bucket instead of bypassing the limit", async () => {
    const limiter = createWindowLimiter(1, 60_000);
    const { store } = fakeStore();
    expect((await ok(good, store, null, limiter)).status).toBe(201);
    expect((await ok({ ...good, claimed: "2026-12-16" }, store, null, limiter)).status).toBe(429);
  });
});

test.describe("correction intake: provider and listing scoping (IDOR)", () => {
  test("an unknown provider is a 404 and nothing is stored", async () => {
    const { store, calls } = fakeStore();
    const r = await ok({ ...good, provider: "nobody-here" }, store);
    expect(r.status).toBe(404);
    expect(calls.some((c) => c.fn === "submit")).toBe(false);
  });

  test("a listing of another provider is refused and looks the same as a missing one", async () => {
    const own = await ok({ ...good, cycle: "cycle:alpha-1" });
    expect(own.status).toBe(201);
    const foreign = await ok({ ...good, cycle: "cycle:beta-1" });
    const missing = await ok({ ...good, cycle: "cycle:does-not-exist" });
    expect(foreign.status).toBe(422);
    expect(missing.status).toBe(422);
    expect(foreign.body).toEqual(missing.body);
    expect(JSON.stringify(foreign.body)).not.toContain("beta");
  });

  test("database errors never reach the client", async () => {
    const { store } = fakeStore();
    store.submit = async () => { throw new Error('connection to "db.secret.internal" refused'); };
    const r = await ok(good, store);
    expect(r.status).toBe(503);
    expect(JSON.stringify(r.body)).not.toContain("secret");
  });
});

test.describe("correction intake: request layer", () => {
  const post = (body: BodyInit, type: string, extra: Record<string, string> = {}) =>
    new Request("http://localhost/api/sources/corrections", { method: "POST", headers: { "content-type": type, "x-real-ip": "198.51.100.20", ...extra }, body });
  const deps = () => ({ limiter: allow });

  test("JSON in, JSON out, never cached", async () => {
    const res = await handleCorrectionRequest(post(JSON.stringify(good), "application/json"), () => fakeStore().store, deps());
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, received: true });
  });

  test("a plain form post works without JavaScript and answers with a page", async () => {
    const form = new URLSearchParams({ provider: "alpha-trust", fact: "deadline", claimed: "2026-12-15", evidenceUrl: "", note: "", cycle: "" });
    const res = await handleCorrectionRequest(post(form.toString(), "application/x-www-form-urlencoded"), () => fakeStore().store, deps());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("We have received your correction");
  });

  test("a form response never echoes unescaped input", async () => {
    const form = new URLSearchParams({ provider: "alpha-trust", fact: "deadline", claimed: "<script>alert(1)</script>" });
    const res = await handleCorrectionRequest(post(form.toString(), "application/x-www-form-urlencoded"), () => fakeStore().store, deps());
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("<script>");
    expect(escapeHtml(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
    const unknownKey = await handleCorrectionRequest(post(JSON.stringify({ ...good, "<img src=x onerror=alert(1)>": 1 }), "application/json"), () => fakeStore().store, deps());
    expect(unknownKey.status).toBe(400);
  });

  test("oversized and malformed bodies are refused before any store call", async () => {
    let made = 0;
    const make = () => { made++; return fakeStore().store; };
    const big = await handleCorrectionRequest(post("x".repeat(MAX_BODY + 1), "application/json", { "content-length": String(MAX_BODY + 1) }), make, deps());
    expect(big.status).toBe(413);
    const bigNoHeader = await handleCorrectionRequest(post(JSON.stringify({ ...good, note: "y".repeat(MAX_BODY) }), "application/json"), make, deps());
    expect(bigNoHeader.status).toBe(413);
    const bad = await handleCorrectionRequest(post("{not json", "application/json"), make, deps());
    expect(bad.status).toBe(400);
    expect(made).toBe(0);
  });

  test("a missing database is a 503, not a crash", async () => {
    const res = await handleCorrectionRequest(post(JSON.stringify(good), "application/json"), () => { throw new Error("Supabase secret key missing"); }, deps());
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain("secret");
  });

  test("the route never applies a correction: the intake module has no apply or edit path", async () => {
    const { readFileSync } = await import("node:fs");
    const sources = ["src/lib/sources/corrections.ts", "src/lib/sources/corrections-http.ts", "src/lib/sources/corrections-server.ts", "src/app/api/sources/corrections/route.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
    expect(sources).not.toMatch(/provenance_apply_correction|source_review_correction|source_clear_fact_flag|m3_record_fact_evidence|opportunity_cycles|opportunity_fact_evidence/);
    expect(sources).toMatch(/source_submit_correction/);
  });
});
