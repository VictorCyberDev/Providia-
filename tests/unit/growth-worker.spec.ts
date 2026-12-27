import { expect, test } from "@playwright/test";
import { chatJson, llmConfig, parseJsonReply, LlmError } from "../../src/lib/growth-os/llm";
import { groundProspect, hostAllowed, privateAddress } from "../../src/lib/growth-os/ground";
import { retryClockSkew } from "../../src/lib/resilience/retry";
import { validateProspects } from "../../src/domain/growth/prospect";

const resp = (body: unknown, status = 200, type = "application/json") => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": type } });
const cfg = llmConfig({ GROQ_API_KEY: "k" })!;

test.describe("llm client", () => {
  test("uses the existing Groq key only; an xAI key is ignored; none when unset", () => {
    expect(llmConfig({ GROQ_API_KEY: "b" })).toMatchObject({ provider: "groq", url: "https://api.groq.com/openai/v1/chat/completions" });
    expect(llmConfig({ XAI_API_KEY: "a" })).toBeNull();
    expect(llmConfig({ XAI_API_KEY: "a", GROQ_API_KEY: "b" })?.provider).toBe("groq");
    expect(llmConfig({})).toBeNull();
  });
  test("parses fenced and embedded JSON; rejects prose", () => {
    expect(parseJsonReply('```json\n[{"a":1}]\n```')).toEqual([{ a: 1 }]);
    expect(parseJsonReply('Sure! Here: [{"a":1}] done')).toEqual([{ a: 1 }]);
    expect(() => parseJsonReply("no json here")).toThrow(LlmError);
  });
  test("returns the parsed reply; retries once on a server error; fails cleanly after", async () => {
    let n = 0;
    const ok = (async () => resp({ choices: [{ message: { content: '[{"x":1}]' } }] })) as typeof fetch;
    expect(await chatJson(cfg, "s", "u", { fetchImpl: ok })).toEqual([{ x: 1 }]);
    const flaky = (async () => (++n === 1 ? resp("err", 500) : resp({ choices: [{ message: { content: "[]" } }] }))) as typeof fetch;
    expect(await chatJson(cfg, "s", "u", { fetchImpl: flaky })).toEqual([]);
    n = 0;
    const down = (async () => { n++; return resp("err", 503); }) as typeof fetch;
    await expect(chatJson(cfg, "s", "u", { fetchImpl: down, retries: 1 })).rejects.toMatchObject({ code: "http" });
    expect(n).toBe(2);
    await expect(chatJson(null, "s", "u")).rejects.toMatchObject({ code: "not_configured" });
  });
  test("a malformed reply is not retried and a hung call times out", async () => {
    let n = 0;
    const bad = (async () => { n++; return resp({ choices: [{ message: { content: "sorry, no" } }] }); }) as typeof fetch;
    await expect(chatJson(cfg, "s", "u", { fetchImpl: bad })).rejects.toMatchObject({ code: "bad_json" });
    expect(n).toBe(1);
    const hang = ((_u: string, init?: RequestInit) => new Promise((_r, rej) => init?.signal?.addEventListener("abort", () => rej(Object.assign(new Error("a"), { name: "AbortError" }))))) as unknown as typeof fetch;
    await expect(chatJson(cfg, "s", "u", { fetchImpl: hang, timeoutMs: 20, retries: 0 })).rejects.toMatchObject({ code: "timeout" });
  });
});

test.describe("grounding", () => {
  test("refuses http, localhost and private addresses", async () => {
    expect(privateAddress("10.1.2.3")).toBe(true);
    expect(privateAddress("169.254.169.254")).toBe(true);
    expect(privateAddress("93.184.216.34")).toBe(false);
    expect(await hostAllowed("http://example.com/")).toBe(false);
    expect(await hostAllowed("https://localhost/")).toBe(false);
    expect(await hostAllowed("https://127.0.0.1/")).toBe(false);
    expect(await hostAllowed("https://intranet.example/", async () => ["10.0.0.5"])).toBe(false);
    expect(await hostAllowed("https://example.org/", async () => ["93.184.216.34"])).toBe(true);
  });
  const prospect = () => validateProspects([{ prospect_type: "student_organization", name: "Lagos Data Science Society", organization: "Lagos Data Science Society", country: "NG", source_urls: ["https://lagos-dss.example/about"], confidence: 0.8, evidence: "Contact us at hello@lagos-dss.example", contact_public: "hello@lagos-dss.example" }]).valid[0]!;
  const allow = async () => true;
  test("keeps a prospect whose page loads and names it; keeps the contact only when the page shows it", async () => {
    const page = (async () => resp("<html><body>Lagos Data Science Society. Email hello@lagos-dss.example</body></html>", 200, "text/html")) as typeof fetch;
    expect((await groundProspect(prospect(), page, allow))?.contact_public).toBe("hello@lagos-dss.example");
    const noContact = (async () => resp("<html><body>Lagos Data Science Society welcomes students</body></html>", 200, "text/html")) as typeof fetch;
    const g = await groundProspect(prospect(), noContact, allow);
    expect(g).not.toBeNull();
    expect(g!.contact_public).toBeNull();
    expect(g!.contact_source).toBeNull();
  });
  test("drops an invented prospect: dead page, wrong page, redirect, non-html", async () => {
    const dead = (async () => resp("no", 404, "text/html")) as typeof fetch;
    const wrong = (async () => resp("<html>A bakery in Paris</html>", 200, "text/html")) as typeof fetch;
    const redirect = (async () => resp("", 302, "text/html")) as typeof fetch;
    const pdf = (async () => resp("%PDF", 200, "application/pdf")) as typeof fetch;
    for (const f of [dead, wrong, redirect, pdf]) expect(await groundProspect(prospect(), f, allow)).toBeNull();
    expect(await groundProspect(prospect(), (async () => resp("<html>Lagos Data Science Society</html>", 200, "text/html")) as typeof fetch, async () => false)).toBeNull();
  });
});

test.describe("clock-skew retry (experiments cron PGRST303)", () => {
  test("retries a JWT-issued-at-future answer and returns the first good one", async () => {
    let n = 0;
    const slept: number[] = [];
    const r = await retryClockSkew(async () => (++n < 3 ? { error: { code: "PGRST303" }, data: null } : { error: null, data: "ok" }), async (ms) => void slept.push(ms));
    expect(r.data).toBe("ok");
    expect(n).toBe(3);
    expect(slept).toEqual([750, 1500]);
  });
  test("gives up after two retries and never retries other errors", async () => {
    let n = 0;
    const r = await retryClockSkew(async () => { n++; return { error: { code: "PGRST303" } }; }, async () => {});
    expect(r.error?.code).toBe("PGRST303");
    expect(n).toBe(3);
    n = 0;
    await retryClockSkew(async () => { n++; return { error: { code: "42501" } }; }, async () => {});
    expect(n).toBe(1);
  });
});

import { discoverPages, groqBrowserSearch, queriesFor, searchProvider } from "../../src/lib/growth-os/discovery";

test.describe("real web discovery", () => {
  test("provider choice: Brave if keyed, else the Groq browser search already in use, else none", () => {
    expect(searchProvider({ BRAVE_SEARCH_API_KEY: "b", GROQ_API_KEY: "g" })?.id).toBe("brave");
    expect(searchProvider({ GROQ_API_KEY: "g" })?.id).toBe("groq_browser_search");
    expect(searchProvider({})).toBeNull();
    expect(groqBrowserSearch({})).toBeNull();
  });
  test("queries come from our priority markets, not from a model", () => {
    const q = queriesFor("campus", ["GH", "KE"], (c) => ({ GH: "Ghana", KE: "Kenya" })[c] ?? c);
    expect(q.length).toBeGreaterThan(0);
    expect(q[0]).toMatch(/Ghana/);
    expect(queriesFor("creator", [], (c) => c)[0]).toMatch(/worldwide/);
  });
  test("search results are fetched by us: social networks and seen hosts are skipped, dead or tiny pages dropped, text bounded", async () => {
    const long = "Society of Data Students. ".repeat(60);
    const fakeSearch = { id: "fake", search: async () => [
      { url: "https://www.facebook.com/x", title: "fb", snippet: "" },
      { url: "https://dss.example/about", title: "DSS", snippet: "" },
      { url: "https://dss.example/events", title: "dup host", snippet: "" },
      { url: "https://seen.example/", title: "seen", snippet: "" },
      { url: "https://dead.example/", title: "dead", snippet: "" },
      { url: "https://tiny.example/", title: "tiny", snippet: "" },
    ] };
    const page = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html" } });
    const f = (async (u: string) => (u.includes("dss.example") ? page(`<html>${long}</html>`) : u.includes("dead") ? page("no", 404) : page("<html>hi</html>"))) as unknown as typeof fetch;
    const r = await discoverPages(fakeSearch, ["q"], { maxPages: 5, seenHosts: new Set(["seen.example"]), f, allowed: async () => true });
    expect(r.pages.map((p) => p.url)).toEqual(["https://dss.example/about"]);
    expect(r.pages[0]!.text.length).toBeLessThanOrEqual(3500);
    expect(r.candidates).toBe(3);
  });
});

import { runGrowthIntelligence, COMMISSIONING_QUOTAS } from "../../src/lib/growth-os/worker";

/** A chainable stand-in for the Supabase client that records inserts and returns empty reads. */
function fakeDb() {
  const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];
  const make = (table: string, op: string): unknown =>
    new Proxy(() => {}, {
      get(_t, prop: string) {
        if (prop === "then") return (res: (v: unknown) => void) => res({ data: op === "insert" ? null : [], count: 0, error: null });
        if (prop === "single" || prop === "maybeSingle") return async () => ({ data: op === "insert" ? { id: `${table}-1` } : null, error: null });
        if (prop === "insert") return (row: Record<string, unknown>) => { inserts.push({ table, row }); return make(table, "insert"); };
        return (..._a: unknown[]) => make(table, op === "insert" ? "insert" : "select");
      },
    });
  const db = { from: (t: string) => make(t, "select"), auth: { admin: { listUsers: async () => ({ data: { users: [] } }) } } };
  return { db: db as never, inserts };
}

test.describe("growth worker, end to end with fakes", () => {
  const page = (body: string) => new Response(body, { status: 200, headers: { "content-type": "text/html" } });
  const prospectJson = (url: string) => JSON.stringify([{ prospect_type: "student_organization", name: "Lagos Data Science Society", organization: "Lagos Data Science Society", country: "NG", source_urls: [url, "https://invented.example/x"], confidence: 0.8, evidence: "Society page", why_fit: "Students planning careers", draft_subject: "Idea for your members", draft_body: "Hello, your members could see verified opportunities that fit them. Would you like a short walkthrough?" }]);
  const search = { id: "fake_search", search: async () => [{ url: "https://lagos-dss.example/about", title: "LDSS", snippet: "" }] };
  const text = "<html>Lagos Data Science Society welcomes students in data and AI. ".repeat(10) + "</html>";
  const fetchOk = (async (u: string) => (u.startsWith("https://api.groq") ? new Response(JSON.stringify({ choices: [{ message: { content: prospectJson("https://lagos-dss.example/about") } }] }), { status: 200 }) : page(text))) as unknown as typeof fetch;

  test("search → fetch → model reads fetched text → validation → grounding → saved as a reviewable prospect with a queue item and provider details", async () => {
    const { db, inserts } = fakeDb();
    const r = await runGrowthIntelligence(db, { trigger: "manual", llm: { provider: "groq", key: "k", url: "https://api.groq.com/x", model: "openai/gpt-oss-20b" }, search, fetchImpl: fetchOk, quotas: { ...COMMISSIONING_QUOTAS, maxLlmCalls: 1, maxSearches: 1 }, ground: async (p) => ({ ...p }), allowed: async () => true });
    expect(r.error).toBeNull();
    const saved = inserts.filter((i) => i.table === "growth_prospects");
    expect(saved).toHaveLength(1);
    expect(saved[0]!.row).toMatchObject({ stage: "ready_for_review", name: "Lagos Data Science Society" });
    expect(saved[0]!.row.source_urls).toEqual(["https://lagos-dss.example/about"]); // the invented URL was dropped
    expect(inserts.some((i) => i.table === "admin_actions" && i.row.kind === "outreach_draft")).toBe(true);
    expect(r.stats?.detail).toMatchObject({ discoveryProvider: "fake_search", reasoningProvider: "groq", model: "openai/gpt-oss-20b", candidates: 1, pagesFetched: 1, saved: 1 });
  });
  test("no search provider → no prospects, and the run says why (the model is never the search engine)", async () => {
    const { db, inserts } = fakeDb();
    const r = await runGrowthIntelligence(db, { trigger: "manual", llm: { provider: "groq", key: "k", url: "u", model: "m" }, search: null, fetchImpl: fetchOk });
    expect(r.error).toBeNull();
    expect(inserts.filter((i) => i.table === "growth_prospects")).toHaveLength(0);
    expect(r.stats?.summary).toMatch(/No search provider/);
  });
  test("malformed model output is surfaced as a failed run; ungrounded prospects are not saved", async () => {
    const { db, inserts } = fakeDb();
    const badModel = (async (u: string) => (u.startsWith("https://api.groq") ? new Response(JSON.stringify({ choices: [{ message: { content: "sorry I cannot" } }] }), { status: 200 }) : page(text))) as unknown as typeof fetch;
    const llm = { provider: "groq" as const, key: "k", url: "https://api.groq.com/x", model: "m" };
    const r1 = await runGrowthIntelligence(db, { trigger: "manual", llm, search, fetchImpl: badModel, quotas: { ...COMMISSIONING_QUOTAS, maxLlmCalls: 1, maxSearches: 1 }, allowed: async () => true });
    expect(r1.error).toMatch(/organization: bad_json/);
    expect(r1.stats?.errors).toBeGreaterThan(0);
    const r2 = await runGrowthIntelligence(db, { trigger: "manual", llm, search, fetchImpl: fetchOk, quotas: { ...COMMISSIONING_QUOTAS, maxLlmCalls: 1, maxSearches: 1 }, ground: async () => null, allowed: async () => true });
    expect(r2.stats?.created).toBe(0);
    expect(inserts.filter((i) => i.table === "growth_prospects")).toHaveLength(0);
  });
  test("no model key → market analysis and brief only", async () => {
    const { db } = fakeDb();
    const r = await runGrowthIntelligence(db, { trigger: "schedule", llm: null, search });
    expect(r.error).toBeNull();
    expect(r.stats?.summary).toMatch(/No model key/);
  });
});
