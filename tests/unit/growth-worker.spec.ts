import { expect, test } from "@playwright/test";
import { chatJson, llmConfig, parseJsonReply, LlmError } from "../../src/lib/growth-os/llm";
import { groundProspect, hostAllowed, privateAddress } from "../../src/lib/growth-os/ground";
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
