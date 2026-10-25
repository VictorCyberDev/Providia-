import { expect, test } from "@playwright/test";
import { compileChannel, checkPayload, compileEmail, compileSocial, compileTelegram, compileWeb, compileWhatsApp, UNSUBSCRIBE_PLACEHOLDER } from "../../src/domain/distribution/channels";
import { socialLength } from "../../src/domain/distribution/channels/text";
import { toDistributable, type StoredAsset } from "../../src/domain/distribution/distributable";
import { CHANNELS, type DistributableAsset } from "../../src/domain/distribution/types";
import { compileNewsroom } from "../../src/domain/today/edition";
import { BUSY_DAY, input } from "./authority-fixture";

const SITE = "https://providia.app";
const result = compileNewsroom(input(BUSY_DAY));
const stored = (d: (typeof result.items)[number]["draft"] | typeof result.edition.draft): StoredAsset => ({
  slug: d.slug, versionId: "00000000-0000-0000-0000-000000000001", version: 1, kind: d.kind, franchise: d.franchise, title: d.headline.text, summary: d.summary.text, updatedOn: d.updatedOn,
  blocks: JSON.parse(JSON.stringify(d.blocks)) as StoredAsset["blocks"],
});
const edition = toDistributable(stored(result.edition.draft), SITE);
const item = toDistributable(stored(result.items.find((i) => i.franchise === "new_opportunity")!.draft), SITE);

test.describe("distribution: one canonical asset, channel-native derivatives", () => {
  test("every channel compiles the real edition and the real items within its own constraints", () => {
    for (const a of [edition, item, ...result.items.map((i) => toDistributable(stored(i.draft), SITE))]) {
      for (const c of CHANNELS) {
        const { violations } = compileChannel(c, a);
        expect(violations, `${a.slug} ${c}`).toEqual([]);
      }
    }
  });

  test("the derivatives are genuinely different texts, not one paragraph copied around", () => {
    const e = compileEmail(edition), w = compileWhatsApp(edition), t = compileTelegram(edition), s = compileSocial(edition);
    expect(new Set([e.text, w.body, t.text, s.post]).size).toBe(4);
    expect(w.body).toMatch(/^\*/); // WhatsApp bold
    expect(t.text).toMatch(/^<b>/); // Telegram HTML
    expect(e.html).toContain("<!doctype html>");
    expect(s.post.length).toBeLessThan(edition.title.length + edition.canonicalUrl.length + 5);
    expect(compileWeb(edition)).toMatchObject({ channel: "web", path: edition.path });
  });

  test("web: canonical path, title <= 70, description <= 160, updated date is the recorded one", () => {
    const w = compileWeb(edition);
    expect(w.title.length).toBeLessThanOrEqual(70);
    expect(w.description.length).toBeLessThanOrEqual(160);
    expect(w.path).toBe(`/today/${BUSY_DAY}`);
    expect(w.updatedOn).toBe(edition.updatedOn);
    expect(compileWeb(item).path).toMatch(/^\/newsroom\/new-/);
  });

  test("email: subject <= 70, preheader <= 110, at most 7 list items, one CTA, unsubscribe placeholder in both parts, no script", () => {
    const e = compileEmail(edition);
    expect(e.subject.length).toBeLessThanOrEqual(70);
    expect(e.preheader.length).toBeLessThanOrEqual(110);
    expect((e.html.match(/<li /g) ?? []).length).toBeLessThanOrEqual(7);
    expect((e.html.match(/Read the full edition/g) ?? []).length).toBe(1);
    expect(e.html).toContain(UNSUBSCRIBE_PLACEHOLDER);
    expect(e.text).toContain(UNSUBSCRIBE_PLACEHOLDER);
    expect(e.html).not.toMatch(/<script/i);
    expect(e.consentKind).toBe("digest");
    expect(e.html).toContain("utm_campaign=today");
    expect(e.subject).not.toMatch(/!/);
  });

  test("email escapes HTML in titles (no injection through listing text)", () => {
    const evil: DistributableAsset = { ...edition, title: `<img src=x onerror=alert(1)> & "q"`, summary: "<script>alert(1)</script>", highlights: [{ text: "<b>x</b>", url: `${SITE}/opportunities/a"b` }] };
    const e = compileEmail(evil);
    expect(e.html).not.toMatch(/<img src=x/i);
    expect(e.html).not.toMatch(/<script>/i);
    expect(e.html).toContain("&lt;img");
    expect(e.html).not.toContain(`href="${SITE}/opportunities/a"b"`);
  });

  test("whatsapp: <= 1000 characters, plain text, raw link, no HTML, no markdown links, opt-in and template stated", () => {
    const w = compileWhatsApp(edition);
    expect(w.body.length).toBeLessThanOrEqual(1000);
    expect(w.body).not.toMatch(/<[a-z/]/i);
    expect(w.body).not.toMatch(/\]\(/);
    expect(w.body).toContain(edition.canonicalUrl);
    expect(w.messaging).toEqual({ optInRequired: true, requiresApprovedTemplate: true });
    expect((w.body.match(/^•/gm) ?? []).length).toBeLessThanOrEqual(5);
    const huge: DistributableAsset = { ...edition, highlights: Array.from({ length: 40 }, (_, i) => ({ text: `Line ${i}: ${"x".repeat(300)}`, url: null })) };
    expect(compileWhatsApp(huge).body.length).toBeLessThanOrEqual(1000);
  });

  test("telegram: sendMessage with parse_mode HTML, only <b>/<a>, escaped text, under the Bot API limit", () => {
    const t = compileTelegram(edition);
    expect(t.method).toBe("sendMessage");
    expect(t.parse_mode).toBe("HTML");
    expect(t.text.length).toBeLessThanOrEqual(1500);
    const tags = [...t.text.matchAll(/<\/?([a-z]+)/g)].map((m) => m[1]);
    expect(tags.every((x) => x === "b" || x === "a")).toBe(true);
    const evil = compileTelegram({ ...edition, title: "Fish & <i>chips</i> < 5", highlights: [] });
    expect(evil.text).toContain("Fish &amp; &lt;i&gt;chips&lt;/i&gt; &lt; 5");
    expect(checkPayload({ ...edition, title: "Fish & <i>chips</i> < 5", highlights: [] }, evil).filter((v) => /unescaped|allows only/.test(v))).toEqual([]);
  });

  test("social: every post <= 280 with links counted as 23, one link per post, at most two hashtags", () => {
    const s = compileSocial(edition);
    for (const p of [s.post, ...s.thread]) {
      expect(socialLength(p)).toBeLessThanOrEqual(280);
      expect((p.match(/https?:\/\//g) ?? []).length).toBeLessThanOrEqual(1);
    }
    expect(s.hashtags.length).toBeLessThanOrEqual(2);
    expect(s.thread.length).toBeLessThanOrEqual(3);
    const long = compileSocial({ ...edition, title: "T".repeat(600) });
    expect(socialLength(long.post)).toBeLessThanOrEqual(280);
    expect(long.post).toContain(edition.canonicalUrl);
  });

  test("the checker REJECTS payloads that break a constraint", () => {
    const e = compileEmail(edition);
    expect(checkPayload(edition, { ...e, subject: "x".repeat(80) })).toContain("email subject must be 1-70 characters");
    expect(checkPayload(edition, { ...e, html: e.html.replace(UNSUBSCRIBE_PLACEHOLDER, "") }).join()).toMatch(/unsubscribe placeholder/);
    expect(checkPayload(edition, { ...e, html: `${e.html}<script>x</script>` }).join()).toMatch(/script/);
    const w = compileWhatsApp(edition);
    expect(checkPayload(edition, { ...w, body: "x".repeat(1100) }).join()).toMatch(/over 1000/);
    expect(checkPayload(edition, { ...w, body: `${w.body} <b>x</b>` }).join()).toMatch(/HTML/);
    expect(checkPayload(edition, { ...w, body: `${w.body} [here](https://x.example)` }).join()).toMatch(/markdown/);
    const s = compileSocial(edition);
    expect(checkPayload(edition, { ...s, post: "y".repeat(300) }).join()).toMatch(/over 280/);
    expect(checkPayload(edition, { ...s, hashtags: ["#a", "#b", "#c"] }).join()).toMatch(/hashtags/);
    const t = compileTelegram(edition);
    expect(checkPayload(edition, { ...t, text: `${t.text}<script>x</script>` }).join()).toMatch(/allows only/);
  });

  test("a derivative can never ADD a fact: a new number, date, amount or link is rejected on every channel", () => {
    const s = compileSocial(edition);
    expect(checkPayload(edition, { ...s, post: `${s.post} Only 3 days left! US$9,999` }).join()).toMatch(/contains a fact the canonical asset does not/);
    const w = compileWhatsApp(edition);
    expect(checkPayload(edition, { ...w, body: `${w.body}\nDeadline extended to 31 December 2031` }).join()).toMatch(/contains a fact/);
    expect(checkPayload(edition, { ...w, body: `${w.body}\nApply: https://phish.example/apply` }).join()).toMatch(/URL that is not in the canonical asset/);
    const e = compileEmail(edition);
    expect(checkPayload(edition, { ...e, text: `${e.text}\nSecret bonus 77` }).join()).toMatch(/contains a fact/);
    // UTM tags on the canonical link are fine
    expect(checkPayload(edition, e)).toEqual([]);
  });

  test("highlights are one-line renderings of utility rows only (no provenance or index rows), each with its page link", () => {
    expect(edition.highlights.length).toBeGreaterThan(3);
    expect(edition.highlights.every((h) => h.text.length > 3)).toBe(true);
    expect(edition.highlights.every((h) => h.url === null || h.url.startsWith(SITE))).toBe(true);
    expect(edition.canonicalUrl).toBe(`${SITE}/today/${BUSY_DAY}`);
  });
});
