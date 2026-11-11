import { expect, test } from "@playwright/test";
import { normaliseMessageId, sendEmailDetailed } from "../../src/lib/notify";

const mail = { from: "Providia <hello@providia.app>", to: "x@example.test", subject: "Hi\r\nBcc: evil@example.test", html: "<p>hi</p>", text: "hi" };
type Call = { url: string; init: RequestInit };
function withFetch(respond: (url: string) => Response | Promise<Response> | null, run: (calls: Call[]) => Promise<void>) {
  return async () => {
    const calls: Call[] = [];
    const real = globalThis.fetch;
    const saved = { b: process.env.BREVO_API_KEY, r: process.env.RESEND_API_KEY, p: process.env.MAIL_PROVIDER };
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      const r = await respond(String(url));
      if (!r) throw new TypeError("network down");
      return r;
    }) as typeof fetch;
    try { await run(calls); } finally {
      globalThis.fetch = real;
      for (const [k, v] of [["BREVO_API_KEY", saved.b], ["RESEND_API_KEY", saved.r], ["MAIL_PROVIDER", saved.p]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
  };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test.describe("mail provider layer: acceptance is not delivery", () => {
  test("Brevo: acceptance returns the normalised message id; the subject cannot carry a header injection", withFetch(() => json(201, { messageId: "<2026.1@smtp-relay.example>" }), async (calls) => {
    delete process.env.MAIL_PROVIDER; process.env.BREVO_API_KEY = "b"; process.env.RESEND_API_KEY = "r";
    const r = await sendEmailDetailed(mail);
    expect(r).toEqual({ ok: true, provider: "brevo", messageId: "2026.1@smtp-relay.example", error: null, retryable: false });
    const body = JSON.parse(String(calls[0].init.body));
    expect(calls[0].url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(body.subject).toBe("Hi Bcc: evil@example.test");   // CR/LF collapsed: no second header line
    expect(body.textContent).toBe("hi");
  }));
  test("MAIL_PROVIDER=resend sends through Resend even when a Brevo key exists", withFetch(() => json(200, { id: "re_123" }), async (calls) => {
    process.env.BREVO_API_KEY = "b"; process.env.RESEND_API_KEY = "r"; process.env.MAIL_PROVIDER = "resend";
    const r = await sendEmailDetailed(mail);
    expect(r).toMatchObject({ ok: true, provider: "resend", messageId: "re_123" });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer r");
  }));
  test("a per-call provider moves one feature to Resend while the global setting (Brevo) is untouched", withFetch((u) => (u.includes("resend") ? json(200, { id: "re_scoped" }) : json(201, { messageId: "<b@x>" })), async (calls) => {
    process.env.BREVO_API_KEY = "b"; process.env.RESEND_API_KEY = "r"; delete process.env.MAIL_PROVIDER;
    expect(await sendEmailDetailed(mail, { provider: "resend" })).toMatchObject({ provider: "resend", messageId: "re_scoped" });
    expect(await sendEmailDetailed(mail)).toMatchObject({ provider: "brevo" });
    expect(await sendEmailDetailed(mail, { provider: "" })).toMatchObject({ provider: "brevo" });
    expect(await sendEmailDetailed(mail, { provider: null })).toMatchObject({ provider: "brevo" });
    expect(calls.map((c) => new URL(c.url).hostname)).toEqual(["api.resend.com", "api.brevo.com", "api.brevo.com", "api.brevo.com"]);
  }));
  test("with only a Resend key, Resend is used; with no key, the failure is explicit and retryable (a config fix can recover it)", withFetch(() => json(200, { id: "re_9" }), async () => {
    delete process.env.BREVO_API_KEY; process.env.RESEND_API_KEY = "r"; delete process.env.MAIL_PROVIDER;
    expect((await sendEmailDetailed(mail)).provider).toBe("resend");
    delete process.env.RESEND_API_KEY;
    expect(await sendEmailDetailed(mail)).toEqual({ ok: false, provider: null, messageId: null, error: "no_provider_configured", retryable: true });
  }));
  test("failure classes: 429/5xx/timeout retry; other 4xx do not; no body, key or address ever reaches the error", withFetch((u) => (u.includes("brevo") ? json(400, { message: "invalid recipient x@example.test key=SECRET" }) : null), async () => {
    process.env.BREVO_API_KEY = "b"; delete process.env.MAIL_PROVIDER;
    const bad = await sendEmailDetailed(mail);
    expect(bad).toEqual({ ok: false, provider: "brevo", messageId: null, error: "http_400", retryable: false });
    expect(JSON.stringify(bad)).not.toMatch(/example\.test|SECRET/);
    delete process.env.BREVO_API_KEY; process.env.RESEND_API_KEY = "r";
    expect(await sendEmailDetailed(mail)).toEqual({ ok: false, provider: "resend", messageId: null, error: "network_or_timeout", retryable: true });
  }));
  test("status classification", async () => {
    for (const [status, retryable] of [[429, true], [500, true], [503, true], [408, true], [400, false], [401, false], [403, false], [422, false]] as const) {
      await withFetch(() => json(status, {}), async () => {
        process.env.RESEND_API_KEY = "r"; delete process.env.BREVO_API_KEY;
        expect((await sendEmailDetailed(mail)).retryable, String(status)).toBe(retryable);
      })();
    }
  });
  test("message ids are stored in one normal form so the webhook can find them", () => {
    expect(normaliseMessageId("<abc@x>")).toBe("abc@x");
    expect(normaliseMessageId("  re_1 ")).toBe("re_1");
    expect(normaliseMessageId("")).toBeNull();
    expect(normaliseMessageId(undefined)).toBeNull();
    expect(normaliseMessageId("x".repeat(500))!.length).toBe(300);
  });
});
