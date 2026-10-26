import { expect, test } from "@playwright/test";
import { channelOf, compileMarketing, countryLabel, FLOOR, type EventRow, type ProfileRow } from "../../src/domain/marketing/compile";

const NOW = new Date("2026-10-27T12:00:00Z");
let seq = 0;
const ev = (o: Partial<EventRow> & { visitor: string }): EventRow => ({ kind: "view", path: "/scholarships", name: null, referrer: null, utm_source: null, utm_medium: null, utm_campaign: null, country: "NG", device: "mobile", signed_in: false, plus: false, ...o, at: o.at ?? `2026-10-20T10:00:0${seq++ % 10}Z` });
/** n visitor-days from one country/channel; the first `converts` of them also save a scholarship. */
const batch = (prefix: string, n: number, o: Partial<EventRow> = {}, converts = 0, extra: string[] = []): EventRow[] =>
  Array.from({ length: n }, (_, i) => [ev({ visitor: `${prefix}${i}`, ...o }), ...(i < converts ? [ev({ visitor: `${prefix}${i}`, kind: "event", name: "save_scholarship", path: "/scholarships/x", ...o }), ...extra.map((e) => ev({ visitor: `${prefix}${i}`, kind: "event", name: e, ...o }))] : [])]).flat();

test.describe("marketing analytics", () => {
  test("counts visitor-days, credits conversions to the visitor-day and reports the rate", () => {
    const m = compileMarketing([...batch("a", 40, {}, 10)], [], { days: 30, now: NOW });
    expect(m.totals.visitorDays).toBe(40);
    expect(m.totals.converted).toBe(10);
    expect(m.totals.conversionPct).toBe(25);
    expect(m.totals.stages.find((s) => s.id === "saved")).toMatchObject({ visitorDays: 10, pctOfVisitors: 25 });
  });

  test("the same visitor on two days is two visitor-days (the hash cannot link days)", () => {
    const m = compileMarketing([...batch("v", 5, { at: "2026-10-20T10:00:00Z" }), ...batch("v", 5, { at: "2026-10-21T10:00:00Z" })], [], { days: 30, now: NOW });
    expect(m.totals.visitorDays).toBe(10);
  });

  test("countries: converting rate per country, small groups removed and counted, never merged", () => {
    const m = compileMarketing([...batch("n", 60, { country: "NG" }, 12), ...batch("g", 40, { country: "GH" }, 2), ...batch("z", 3, { country: "ZA" }, 3)], [], { days: 30, now: NOW });
    expect(m.countries.map((c) => c.key)).toEqual(["NG", "GH"]);
    expect(m.countries[0]).toMatchObject({ visitorDays: 60, conversionPct: 20, label: expect.stringContaining("Nigeria") });
    expect(m.countries[1]).toMatchObject({ conversionPct: 5 });
    expect(m.hidden.countries).toBe(1);
    expect(m.countries.reduce((s, c) => s + c.visitorDays, 0)).toBe(100);
  });

  test("channel: a tagged utm_source wins over the referrer, referrers are named, no referrer is direct", () => {
    expect(channelOf({ utm_source: "whatsapp", referrer: "t.co" })).toBe("WhatsApp");
    expect(channelOf({ utm_source: null, referrer: "https://www.google.com.ng/" })).toBe("Google");
    expect(channelOf({ utm_source: null, referrer: "l.facebook.com" })).toBe("Facebook");
    expect(channelOf({ utm_source: "newsletter-oct", referrer: null })).toBe("Tagged: newsletter-oct");
    expect(channelOf({ utm_source: null, referrer: "blog.example.org" })).toBe("blog.example.org");
    expect(channelOf({ utm_source: null, referrer: null })).toBe("Direct / app");
  });

  test("channels and campaigns come from the first row that carries them, and convert independently", () => {
    const rows = [...batch("w", 30, { referrer: "t.me", utm_campaign: "October-Roundup" }, 15), ...batch("d", 30, {}, 3)];
    const m = compileMarketing(rows, [], { days: 30, now: NOW });
    expect(m.channels.find((c) => c.label === "Telegram")).toMatchObject({ visitorDays: 30, conversionPct: 50 });
    expect(m.channels.find((c) => c.label === "Direct / app")).toMatchObject({ conversionPct: 10 });
    expect(m.campaigns).toHaveLength(1);
    expect(m.campaigns[0]).toMatchObject({ key: "october-roundup", visitorDays: 30 });
    expect(m.notes.some((x) => x.title.startsWith("Telegram converts best"))).toBe(true);
  });

  test("the funnel reports each step against all visitors and against the step before", () => {
    const m = compileMarketing([...batch("f", 100, {}, 40, ["upgrade_click"])], [], { days: 30, now: NOW });
    const up = m.totals.stages.find((s) => s.id === "upgrade")!;
    expect(up).toMatchObject({ visitorDays: 40, pctOfVisitors: 40 });
    expect(m.totals.stages.find((s) => s.id === "checkout")?.visitorDays).toBe(0);
  });

  test("admin and api paths are never counted as traffic", () => {
    const m = compileMarketing([...batch("a", 10, { path: "/admin/marketing" }), ...batch("p", 6, { path: "/api/t" }), ...batch("u", 6)], [], { days: 30, now: NOW });
    expect(m.totals.visitorDays).toBe(6);
    expect(m.pages.every((p) => !/^\/(admin|api)/.test(p.path))).toBe(true);
  });

  test("pages: visitor-days and where conversions happen, below the floor hidden", () => {
    const m = compileMarketing([...batch("a", 20, { path: "/opportunities/x" }, 8), ...batch("b", 3, { path: "/rare" })], [], { days: 30, now: NOW });
    expect(m.pages.map((p) => p.path)).toContain("/opportunities/x");
    expect(m.pages.map((p) => p.path)).not.toContain("/rare");
    expect(m.convertingPages[0]).toMatchObject({ path: "/opportunities/x", conversions: 8 });
    expect(m.hidden.pages).toBeGreaterThanOrEqual(1);
  });

  test("registered users by country: self-stated country, Plus counted, countries under 5 hidden", () => {
    const profiles: ProfileRow[] = [
      ...Array.from({ length: 12 }, (_, i): ProfileRow => ({ country: "NG", plan: i < 6 ? "plus" : "free", paid_until: null, plus_until: null })),
      ...Array.from({ length: 5 }, (): ProfileRow => ({ country: "gh", plan: "free", paid_until: "2026-12-01T00:00:00Z", plus_until: null })),
      ...Array.from({ length: 2 }, (): ProfileRow => ({ country: "KE", plan: "free", paid_until: null, plus_until: null })),
      { country: "", plan: "free", paid_until: null, plus_until: null },
    ];
    const m = compileMarketing([], profiles, { days: 30, now: NOW });
    expect(m.registered.map((r) => [r.key, r.users, r.plus])).toEqual([["NG", 12, 6], ["GH", 5, 5]]);
    expect(m.hidden.registered).toBe(1);
    expect(m.registeredTotal).toEqual({ users: 20, plus: 11, withCountry: 19 });
  });

  test("too little traffic says so instead of ranking tiny groups", () => {
    const m = compileMarketing(batch("a", 10, {}, 5), [], { days: 7, now: NOW });
    expect(m.notes[0]?.title).toMatch(/Too little traffic/);
    expect(m.notes.some((n) => /converts best/.test(n.title))).toBe(false);
  });

  test("a capped read is reported", () => {
    expect(compileMarketing([], [], { days: 90, now: NOW, truncated: true }).notes.some((n) => /capped/.test(n.title))).toBe(true);
  });

  test("country labels are readable and unknown stays unknown", () => {
    expect(countryLabel("ng")).toContain("Nigeria");
    expect(countryLabel("XX")).toBe("Unknown");
    expect(countryLabel(null)).toBe("Unknown");
    expect(FLOOR).toBe(5);
  });

  test("daily trend is sorted by date with conversions", () => {
    const m = compileMarketing([...batch("a", 5, { at: "2026-10-21T10:00:00Z" }, 2), ...batch("b", 5, { at: "2026-10-20T10:00:00Z" })], [], { days: 30, now: NOW });
    expect(m.trend).toEqual([{ date: "2026-10-20", visitorDays: 5, converted: 0 }, { date: "2026-10-21", visitorDays: 5, converted: 2 }]);
  });
});
