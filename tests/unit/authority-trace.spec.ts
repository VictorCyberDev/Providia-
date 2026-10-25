import { expect, test } from "@playwright/test";
import { persistPayload, deriveSources } from "../../src/domain/authority/assemble";
import { validateAsset } from "../../src/domain/authority/trace";
import { factualTokens } from "../../src/domain/authority/tokens";
import type { AssetDraft } from "../../src/domain/authority/types";
import { compileNewsroom } from "../../src/domain/today/edition";
import { BUSY_DAY, input } from "./authority-fixture";

const result = compileNewsroom(input(BUSY_DAY));
const item = result.items.find((i) => i.franchise === "new_opportunity")!.draft;
const clone = (d: AssetDraft): AssetDraft => JSON.parse(JSON.stringify(d)) as AssetDraft;

test.describe("authority: claim-trace validator", () => {
  test("every asset compiled from the real data traces completely (zero violations, nothing rejected)", () => {
    expect(result.rejected).toEqual([]);
    for (const d of [...result.items.map((i) => i.draft), result.edition.draft]) {
      const v = validateAsset(d);
      expect(v.violations, d.slug).toEqual([]);
    }
    expect(result.items.length).toBeGreaterThan(5);
  });

  test("a claim with no trace FAILS the asset", () => {
    const d = clone(item);
    d.summary = { ...d.summary, traces: [] };
    const v = validateAsset(d);
    expect(v.ok).toBe(false);
    expect(v.violations.map((x) => x.code)).toContain("claim_untraced");
  });

  test("a trace to a fact the asset does not declare FAILS", () => {
    const d = clone(item);
    d.headline = { ...d.headline, traces: ["fact:made-up:deadline"] };
    expect(validateAsset(d).violations.map((x) => x.code)).toContain("trace_unknown_ref");
  });

  test("a claim that says something its facts do not contain FAILS (a wrong date, an invented amount)", () => {
    const d = clone(item);
    d.summary = { ...d.summary, text: `${d.summary.text} Applicants receive US$250,000 and the deadline moved to 3 March 2031.` };
    const v = validateAsset(d);
    expect(v.ok).toBe(false);
    const unsupported = v.violations.filter((x) => x.code === "claim_token_unsupported");
    expect(unsupported.length).toBe(1);
    expect(unsupported[0]!.detail).toMatch(/250000|2031|march/);
  });

  test("a label (static text) may not carry a number, date, amount or link", () => {
    for (const bad of ["Top 10 deadlines", "Closes 9 November", "Worth US$500", "See https://example.org"]) {
      const d = clone(item);
      d.blocks[0]!.heading = { id: "x", kind: "label", text: bad, traces: [] };
      expect(validateAsset(d).violations.map((x) => x.code), bad).toContain("label_has_factual_token");
    }
    const ok = clone(item);
    ok.blocks[0]!.heading = { id: "x2", kind: "label", text: "The opportunity, in short", traces: [] };
    expect(validateAsset(ok).ok).toBe(true);
  });

  test("a table row that cites no fact, or cells beyond its facts, FAILS", () => {
    const d = clone(item);
    d.blocks[0]!.rows[0]!.refs = [];
    expect(validateAsset(d).violations.map((x) => x.code)).toContain("row_untraced");
    const e = clone(item);
    e.blocks[0]!.rows[0]!.cells.deadline = "1 January 2099";
    expect(validateAsset(e).violations.map((x) => x.code)).toContain("row_token_unsupported");
  });

  test("an optional resolver makes an unresolvable source record a violation (e.g. a fact that no longer exists)", () => {
    const v = validateAsset(item, { resolve: () => false });
    expect(v.ok).toBe(false);
    expect(v.violations.map((x) => x.code)).toContain("trace_unresolved");
    expect(validateAsset(item, { resolve: () => true }).ok).toBe(true);
  });

  test("an asset with no facts fails; duplicate segment ids fail; a link must be site-relative", () => {
    const none = clone(item);
    none.facts = [];
    expect(validateAsset(none).violations.map((x) => x.code)).toContain("no_facts");
    const dup = clone(item);
    dup.summary = { ...dup.summary, id: dup.headline.id };
    expect(validateAsset(dup).violations.map((x) => x.code)).toContain("duplicate_segment_id");
    const link = clone(item);
    link.links = [{ path: "https://evil.example/x", anchor: "x", rel: "related" }];
    expect(validateAsset(link).violations.map((x) => x.code)).toContain("bad_link");
  });

  test("factual tokens: numbers, months, currency and URLs; the verb 'may' is not a month", () => {
    const t = factualTokens("Closes 9 November 2026, US$1,500 (10%). See https://Example.org/a/?x=1.");
    expect(t).toContain("n:9");
    expect(t).toContain("n:2026");
    expect(t).toContain("n:1500");
    expect(t).toContain("m:november");
    expect(t).toContain("c:$");
    expect(t).toContain("c:%");
    expect([...t].some((x) => x.startsWith("url:https://example.org/a/?x=1"))).toBe(true);
    expect(factualTokens("You may apply")).not.toContain("m:may");
    expect(factualTokens("Closes 9 May")).toContain("m:may");
  });

  test("the persistence payload carries exactly what the SQL backstop requires: fact refs, grounded sources, traced claims", () => {
    const p = persistPayload(item, { siteUrl: "https://providia.app" });
    expect(p.fact_refs.length).toBeGreaterThan(0);
    expect(p.claims.every((c) => c.traces.length > 0)).toBe(true);
    const refs = new Set(p.fact_refs.map((f) => f.ref));
    expect(p.claims.every((c) => c.traces.every((t) => refs.has(t)))).toBe(true);
    expect(p.sources.some((s) => ["opportunity_cycle", "official_url", "internal_page"].includes(s.source_type))).toBe(true);
    expect(p.content_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(p.fact_refs.every((f) => /^[0-9a-f]{16,64}$/.test(f.fingerprint))).toBe(true);
    // the same asset hashes the same; one changed word does not
    expect(persistPayload(item).content_hash).toBe(p.content_hash);
    const changed = clone(item);
    changed.summary = { ...changed.summary, text: `${changed.summary.text}.` };
    expect(persistPayload(changed).content_hash).not.toBe(p.content_hash);
  });

  test("every real asset is grounded for the database backstop: at least one opportunity cycle, official URL or internal page source", () => {
    for (const d of [...result.items.map((i) => i.draft), result.edition.draft]) {
      expect(deriveSources(d.facts).some((s) => ["opportunity_cycle", "official_url", "internal_page"].includes(s.source_type)), d.slug).toBe(true);
    }
  });

  test("sources derived from facts name the official page and the cycle, https only", () => {
    const s = deriveSources(item.facts);
    expect(s.some((x) => x.source_type === "official_url" && x.ref.startsWith("https://"))).toBe(true);
    expect(s.some((x) => x.source_type === "opportunity_cycle")).toBe(true);
  });
});
