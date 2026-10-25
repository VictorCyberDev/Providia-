import { expect, test } from "@playwright/test";
import { compileChannel, UNSUBSCRIBE_PLACEHOLDER } from "../../src/domain/distribution/channels";
import { toDistributable, type StoredAsset } from "../../src/domain/distribution/distributable";
import { emailDecision, type RecipientFacts } from "../../src/domain/distribution/optout";
import type { Channel, ClaimedJob } from "../../src/domain/distribution/types";
import { compileNewsroom } from "../../src/domain/today/edition";
import { emailAdapter, exportAdapter, NOT_CONNECTED, telegramAdapter, webAdapter, type EmailRecipient } from "../../src/lib/distribution/adapters";
import { MemoryDistributionStore } from "../../src/lib/distribution/memory-store";
import { runDistribution } from "../../src/lib/distribution/worker";
import { BUSY_DAY, input } from "./authority-fixture";

const d = compileNewsroom(input(BUSY_DAY)).edition.draft;
const asset: StoredAsset = { slug: d.slug, versionId: "v-1", version: 1, kind: "edition", franchise: d.franchise, title: d.headline.text, summary: d.summary.text, updatedOn: d.updatedOn, blocks: JSON.parse(JSON.stringify(d.blocks)) as StoredAsset["blocks"] };
const dist = toDistributable(asset, "https://providia.app");
const job = (channel: Channel, id = "job-1"): ClaimedJob => ({ id, contentVersionId: "v-1", channel, audienceSegment: "all", scheduleSlot: "s", payload: compileChannel(channel, dist).payload, attempt: 1, maxAttempts: 5 });

const ok: RecipientFacts = { emailConfirmed: true, deleting: false, consent: { on: true, since: 2000 }, optOutAt: null };
const person = (uid: string, over: Partial<RecipientFacts> = {}): EmailRecipient => ({ uid, email: `${uid}@example.com`, facts: { ...ok, ...over } });

test.describe("distribution: email honours consent and opt-outs (same rule as reminders.ts)", () => {
  test("emailDecision: every reason a person must NOT be emailed", () => {
    expect(emailDecision(ok)).toEqual({ send: true });
    expect(emailDecision({ ...ok, emailConfirmed: false })).toEqual({ send: false, reason: "unconfirmed_email" });
    expect(emailDecision({ ...ok, deleting: true })).toEqual({ send: false, reason: "account_deleting" });
    expect(emailDecision({ ...ok, consent: undefined })).toEqual({ send: false, reason: "consent_off" });
    expect(emailDecision({ ...ok, consent: { on: false, since: null } })).toEqual({ send: false, reason: "consent_off" });
    expect(emailDecision({ ...ok, optOutAt: 3000 })).toEqual({ send: false, reason: "unsubscribed" }); // unsubscribed after turning it on
    expect(emailDecision({ ...ok, optOutAt: 2000 })).toEqual({ send: false, reason: "unsubscribed" }); // same instant: the unsubscribe wins
    expect(emailDecision({ ...ok, optOutAt: 1000 })).toEqual({ send: true }); // turned it back ON after unsubscribing: fresh consent
  });

  test("the decision matches reminders.ts wants() for the same facts", async () => {
    const src = (await import("node:fs")).readFileSync("src/lib/reminders.ts", "utf8");
    expect(src).toMatch(/return !out \|\| \(c\.since \?\? 0\) > out/);
    for (const [since, out, expected] of [[2000, 1000, true], [2000, 2000, false], [2000, 3000, false], [null, 1, false]] as const) {
      expect(emailDecision({ ...ok, consent: { on: true, since }, optOutAt: out }).send).toBe(expected);
    }
  });

  test("the adapter sends only to eligible people, records why the others were skipped, and personalises the unsubscribe link", async () => {
    const store = new MemoryDistributionStore();
    const sent: Array<{ to: string; html: string; headers: Record<string, string> }> = [];
    const people = [person("a"), person("b", { consent: { on: false, since: null } }), person("c", { optOutAt: 5000 }), person("d", { emailConfirmed: false }), person("e", { deleting: true }), person("f")];
    const a = emailAdapter({ store, configured: () => true, recipients: async () => people, send: async (m) => { sent.push(m); return true; }, unsubscribeUrl: (uid) => `https://providia.app/unsubscribe?u=${uid}&k=digest&t=tok`, now: () => 1 });
    const out = await a.deliver(job("email"));
    expect(out.kind).toBe("sent");
    expect(sent.map((s) => s.to)).toEqual(["a@example.com", "f@example.com"]);
    expect(sent[0]!.html).toContain("u=a&k=digest");
    expect(sent[0]!.html).not.toContain(UNSUBSCRIBE_PLACEHOLDER);
    expect(sent[0]!.headers["List-Unsubscribe"]).toContain("/api/unsubscribe?u=a");
    expect(sent[0]!.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(await store.deliveryCounts("job-1")).toEqual({ sent: 2, skipped: 4, failed: 0, reserved: 0 });
  });

  test("a retried job never emails the same person twice, and resumes with the people that failed", async () => {
    const store = new MemoryDistributionStore();
    const sent: string[] = [];
    let failB = true;
    const people = [person("a"), person("b"), person("c")];
    const mk = () => emailAdapter({ store, configured: () => true, recipients: async () => people, send: async (m) => { if (m.to.startsWith("b") && failB) return false; sent.push(m.to); return true; }, unsubscribeUrl: () => "https://providia.app/unsubscribe?x", now: () => 1 });
    const first = await mk().deliver(job("email"));
    expect(first.kind).toBe("retry");
    expect(sent).toEqual(["a@example.com", "c@example.com"]);
    failB = false;
    const second = await mk().deliver(job("email"));
    expect(second.kind).toBe("sent");
    expect(sent).toEqual(["a@example.com", "c@example.com", "b@example.com"]); // a and c were not emailed again
    // a third run (someone replays the job) sends nothing more
    await mk().deliver(job("email"));
    expect(sent).toHaveLength(3);
  });

  test("a provider that throws is a failed delivery for that person, not a crash and not a send", async () => {
    const store = new MemoryDistributionStore();
    const a = emailAdapter({ store, configured: () => true, recipients: async () => [person("a")], send: async () => { throw new Error("smtp"); }, unsubscribeUrl: () => "https://providia.app/unsubscribe?x", now: () => 1 });
    expect((await a.deliver(job("email"))).kind).toBe("retry");
    expect(await store.deliveryCounts("job-1")).toMatchObject({ sent: 0, failed: 1 });
  });

  test("a time budget stops new sends and asks for a retry; the rest is picked up later without repeats", async () => {
    const store = new MemoryDistributionStore();
    let t = 0;
    const sent: string[] = [];
    const people = [person("a"), person("b"), person("c")];
    const mk = (budgetMs: number) => emailAdapter({ store, configured: () => true, recipients: async () => people, send: async (m) => { sent.push(m.to); t += 10; return true; }, unsubscribeUrl: () => "https://providia.app/unsubscribe?x", now: () => t, budgetMs });
    const first = await mk(15).deliver(job("email"));
    expect(first.kind).toBe("retry");
    expect(sent.length).toBeLessThan(3);
    const second = await mk(10_000).deliver(job("email"));
    expect(second.kind).toBe("sent");
    expect([...sent].sort()).toEqual(["a@example.com", "b@example.com", "c@example.com"]);
  });

  test("with no mail provider key it EXPORTS and says exactly what is missing; nobody is emailed", async () => {
    const store = new MemoryDistributionStore();
    const sent: string[] = [];
    const a = emailAdapter({ store, configured: () => false, recipients: async () => [person("a")], send: async (m) => { sent.push(m.to); return true; }, unsubscribeUrl: () => "x" });
    expect(a.status()).toEqual({ connected: false, note: NOT_CONNECTED("a mail provider key (BREVO_API_KEY or RESEND_API_KEY)") });
    const out = await a.deliver(job("email"));
    expect(out).toMatchObject({ kind: "exported" });
    expect((out as { note: string }).note).toMatch(/^adapter not connected: needs/);
    expect(sent).toEqual([]);
  });

  test("nobody eligible is 'skipped', never 'sent'", async () => {
    const store = new MemoryDistributionStore();
    const a = emailAdapter({ store, configured: () => true, recipients: async () => [person("a", { consent: { on: false, since: null } })], send: async () => true, unsubscribeUrl: () => "x", now: () => 1 });
    const out = await a.deliver(job("email"));
    expect(out.kind).toBe("skipped");
  });

  test("end to end through the worker: opt-out honoured, one send, job recorded sent only after the provider accepted", async () => {
    const store = new MemoryDistributionStore();
    await store.enqueue({ contentVersionId: "v-1", channel: "email", audienceSegment: "digest_subscribers", scheduleSlot: "2026-10-26", payload: job("email").payload });
    const sent: string[] = [];
    const a = emailAdapter({ store, configured: () => true, recipients: async () => [person("a"), person("b", { optOutAt: 9999 })], send: async (m) => { sent.push(m.to); return true; }, unsubscribeUrl: () => "https://providia.app/unsubscribe?x", now: () => 1 });
    const rep = await runDistribution({ store, adapters: { email: a }, worker: "w" });
    expect(rep.sent).toBe(1);
    expect(sent).toEqual(["a@example.com"]);
    expect([...store.jobs.values()][0]).toMatchObject({ status: "sent", publicationState: "published" });
  });
});

test.describe("distribution: Telegram sender is disabled without credentials and only uses the Bot API sendMessage", () => {
  const TOKEN = "123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij";
  const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  test("no token or no chat id: exports, says what is needed, makes NO network call", async () => {
    let calls = 0;
    for (const deps of [{ token: undefined, chatId: "1" }, { token: TOKEN, chatId: undefined }, { token: "not-a-token", chatId: "1" }]) {
      const a = telegramAdapter({ ...deps, fetch: (async () => { calls++; return res(200, {}); }) as typeof fetch });
      expect(a.status().connected).toBe(false);
      const out = await a.deliver(job("telegram"));
      expect(out.kind).toBe("exported");
      expect((out as { note: string }).note).toBe("adapter not connected: needs a Telegram bot token (TELEGRAM_BOT_TOKEN) and a chat id (TELEGRAM_CHAT_ID)");
    }
    expect(calls).toBe(0);
  });

  test("with credentials it POSTs sendMessage with the compiled text and records the message id", async () => {
    const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
    const a = telegramAdapter({ token: TOKEN, chatId: "-100123", fetch: (async (url: string, init: RequestInit) => { seen.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> }); return res(200, { ok: true, result: { message_id: 42 } }); }) as unknown as typeof fetch });
    const j = job("telegram");
    const out = await a.deliver(j);
    expect(out).toEqual({ kind: "sent", externalId: "42" });
    expect(seen[0]!.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(seen[0]!.body).toMatchObject({ chat_id: "-100123", parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    expect(seen[0]!.body.text).toBe((j.payload as { text: string }).text);
  });

  test("429 and 5xx and network errors retry; 4xx and ok:false are permanent; the token never appears in an error", async () => {
    const run = (f: () => Promise<Response>) => telegramAdapter({ token: TOKEN, chatId: "1", fetch: f as unknown as typeof fetch }).deliver(job("telegram"));
    expect((await run(async () => res(429, { ok: false }))).kind).toBe("retry");
    expect((await run(async () => res(502, {}))).kind).toBe("retry");
    const net = await run(async () => { throw new Error(`connect ECONNRESET https://api.telegram.org/bot${TOKEN}/sendMessage`); });
    expect(net).toMatchObject({ kind: "retry" });
    expect(JSON.stringify(net)).not.toContain(TOKEN);
    const bad = await run(async () => res(400, { ok: false, description: "Bad Request: chat not found" }));
    expect(bad).toMatchObject({ kind: "failed" });
    expect(JSON.stringify(bad)).not.toContain(TOKEN);
    expect((await run(async () => res(200, { ok: false }))).kind).toBe("failed");
    expect((await run(async () => res(200, { ok: true, result: {} }))).kind).toBe("failed"); // no message id: not a confirmed send
  });

  test("a non-telegram payload is refused", async () => {
    const a = telegramAdapter({ token: TOKEN, chatId: "1", fetch: (async () => res(200, { ok: true, result: { message_id: 1 } })) as unknown as typeof fetch });
    expect((await a.deliver(job("whatsapp"))).kind).toBe("failed");
  });
});

test.describe("distribution: adapters without a provider never fake a send", () => {
  test("WhatsApp and social export ready-to-send payloads and say 'adapter not connected: needs ...'", async () => {
    for (const [c, needs] of [["whatsapp", "WhatsApp Business Platform credentials and an approved message template"], ["social", "a connected social network account and its API credentials"]] as const) {
      const a = exportAdapter(c, needs);
      expect(a.status()).toEqual({ connected: false, note: `adapter not connected: needs ${needs}` });
      const out = await a.deliver(job(c));
      expect(out.kind).toBe("exported");
      expect(out.kind).not.toBe("sent");
    }
  });

  test("the web adapter sends only when the version really is published", async () => {
    const store = new MemoryDistributionStore();
    const a = webAdapter(store);
    expect((await a.deliver(job("web"))).kind).toBe("failed");
    store.published.add("v-1");
    expect(await a.deliver(job("web"))).toMatchObject({ kind: "sent" });
  });

  test("nothing in the adapter sources invents a provider endpoint: the only hosts are the ones the repo already uses or the documented Telegram Bot API", async () => {
    const raw = (await import("node:fs")).readFileSync("src/lib/distribution/adapters.ts", "utf8");
    const src = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""); // code only, not documentation links in comments
    const hosts = [...src.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]);
    expect(new Set(hosts)).toEqual(new Set(["api.telegram.org"]));
  });
});
