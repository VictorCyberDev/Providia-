import { expect, test } from "@playwright/test";
import { K_FLOOR, kBreakdown, kScalar, makeTable, makeTile, readMetric, breakdownTable, parseSqlSection, scalarText, sectionOf, unavailableSection, fmtAgo, fmtHours, missingText } from "../../src/lib/control-room/model";
import { AS_OF, floored, ok, notConnected, unavailable, section } from "./controlroom-fixtures";

const spec = { id: "t", label: "T", definition: "d", window: "w", source: "s", confidence: "c" };

test.describe("control room: k-anonymity", () => {
  test("floor is 5", () => expect(K_FLOOR).toBe(5));

  test("buckets below the floor are removed, counted but never named, and the total is withheld", () => {
    const b = kBreakdown({ rows: [{ label: "a", n: 7 }, { label: "b", n: 5 }, { label: "c", n: 4 }, { label: "d", n: 1 }], hidden_buckets: 0, total: 17 });
    expect(b.rows.map((r) => r.label)).toEqual(["a", "b"]);
    expect(b.hiddenBuckets).toBe(2);
    expect(b.total).toBeNull();
    expect(JSON.stringify(b)).not.toMatch(/"c"|"d"/);
  });

  test("re-applies the floor even when the database payload was not floored (defence in depth)", () => {
    const b = kBreakdown([{ label: "rare", n: 2 }, { label: "common", n: 30 }]);
    expect(b.rows).toEqual([{ label: "common", n: 30, extra: {} }]);
    expect(b.hiddenBuckets).toBe(1);
    expect(b.total).toBeNull();
  });

  test("a hidden bucket already reported by the database keeps the total withheld", () => {
    const b = kBreakdown(floored([{ label: "a", n: 9 }], 1));
    expect(b.total).toBeNull();
    expect(b.hiddenBuckets).toBe(1);
  });

  test("total is shown only when nothing is hidden; empty is a real empty", () => {
    expect(kBreakdown(floored([{ label: "a", n: 9 }, { label: "b", n: 5 }])).total).toBe(14);
    expect(kBreakdown(floored([])).total).toBe(0);
    expect(kBreakdown(null).rows).toEqual([]);
  });

  test("scalars: zero is shown, 1 to 4 are suppressed, 5 and above are shown", () => {
    expect(kScalar({ n: 0 })).toEqual({ n: 0, suppressed: false });
    for (const n of [1, 2, 3, 4]) expect(kScalar({ n })).toEqual({ n: null, suppressed: true });
    expect(kScalar({ n: 5 })).toEqual({ n: 5, suppressed: false });
    expect(kScalar({ n: null, suppressed: true }).suppressed).toBe(true);
    expect(kScalar(undefined)).toEqual({ n: null, suppressed: false });
    expect(scalarText(kScalar({ n: 3 }))).toBe("fewer than 5");
    expect(scalarText(kScalar({ n: 0 }))).toBe("0");
  });

  test("a table built from a breakdown never contains a hidden label or count and says why", () => {
    const t = breakdownTable({ id: "x", caption: "c", labelHeader: "L", countHeader: "N", empty: "none" }, ok(floored([{ label: "big", n: 12 }, { label: "tiny-secret", n: 2 }], 1)));
    expect(t.rows).toEqual([["big", "12"]]);
    expect(JSON.stringify(t)).not.toContain("tiny-secret");
    expect(t.note).toContain("fewer than 5");
    expect(t.note).toContain("no total");
  });
});

test.describe("control room: honest states", () => {
  test("a not_connected metric yields no value and a reason, never a zero", () => {
    const t = makeTile(spec, readMetric(section({ m: notConnected("public.billing_subscriptions") }), "m"), AS_OF, () => ({ value: "0" }));
    expect(t.state).toBe("not_connected");
    expect(t.value).toBeNull();
    expect(t.reason).toContain("billing_subscriptions");
  });

  test("an unavailable metric yields 'unavailable: <reason>' and no value", () => {
    const t = makeTile(spec, readMetric(section({ m: unavailable("permission denied") }), "m"), AS_OF, () => ({ value: "0" }));
    expect(t.state).toBe("unavailable");
    expect(t.value).toBeNull();
    expect(t.reason).toBe("unavailable: permission denied");
  });

  test("an absent or malformed metric is unavailable, not an empty success", () => {
    expect(readMetric(section({}), "m")).toMatchObject({ state: "unavailable" });
    expect(readMetric(section({ m: "oops" }), "m")).toMatchObject({ state: "unavailable" });
    expect(readMetric(section({ m: { state: "weird" } }), "m")).toMatchObject({ state: "unavailable", reason: "malformed metric envelope" });
    expect(readMetric(null, "m")).toMatchObject({ state: "unavailable" });
  });

  test("a formatter that throws on bad data becomes unavailable instead of crashing the section", () => {
    const t = makeTile(spec, ok(null), AS_OF, (v) => ({ value: String((v as { x: { y: number } }).x.y) }));
    expect(t.state).toBe("unavailable");
    expect(t.reason).toContain("malformed");
    const tbl = makeTable({ id: "t", caption: "c", columns: ["a"], empty: "e" }, ok(null), (v) => [[String((v as { x: { y: number } }).x.y)]]);
    expect(tbl.state).toBe("unavailable");
    expect(tbl.rows).toEqual([]);
  });

  test("every tile carries definition, window, source, as-of and confidence", () => {
    for (const metric of [ok(1), notConnected("public.x"), unavailable("boom")]) {
      const t = makeTile(spec, metric as never, AS_OF, () => ({ value: "1" }));
      expect(t).toMatchObject({ definition: "d", window: "w", source: "s", asOf: AS_OF, confidence: "c" });
    }
  });

  test("an empty table says so rather than rendering an empty grid", () => {
    const t = makeTable({ id: "t", caption: "c", columns: ["a"], empty: "Nothing here." }, ok([]), () => []);
    expect(t.empty).toBe("Nothing here.");
  });

  test("section state: ok, partial, unavailable", () => {
    const def = { id: "s", title: "S", summary: "x" };
    const good = makeTile(spec, ok(1), AS_OF, () => ({ value: "1" }));
    const nc = makeTile(spec, notConnected("public.x") as never, AS_OF, () => ({ value: "1" }));
    const bad = makeTile(spec, unavailable("x") as never, AS_OF, () => ({ value: "1" }));
    expect(sectionOf(def, AS_OF, [good], []).state).toBe("ok");
    expect(sectionOf(def, AS_OF, [good, nc], []).state).toBe("partial");
    expect(sectionOf(def, AS_OF, [bad], []).state).toBe("unavailable");
    const u = unavailableSection(def, "boom");
    expect(u).toMatchObject({ state: "unavailable", reason: "unavailable: boom", tiles: [], tables: [] });
  });

  test("parseSqlSection rejects an unexpected response shape", () => {
    expect(() => parseSqlSection(null)).toThrow();
    expect(() => parseSqlSection({ as_of: "x" })).toThrow();
    expect(parseSqlSection({ as_of: AS_OF, metrics: {} }).as_of).toBe(AS_OF);
  });

  test("formatting is as-of based and deterministic", () => {
    expect(fmtAgo("2026-10-01T09:00:00+00:00", AS_OF)).toBe("3 h ago");
    expect(fmtAgo("2026-09-26T12:00:00+00:00", AS_OF)).toBe("5 d ago");
    expect(fmtAgo(null, AS_OF)).toBe("never recorded");
    expect(fmtHours(120)).toBe("5.0 d");
    expect(fmtHours(30.5)).toBe("30.5 h");
    expect(missingText(["public.a", "public.b"])).toBe("not connected: a, b not present in this database");
  });
});
