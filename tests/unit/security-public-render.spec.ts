import { expect, test } from "@playwright/test";
import { NextRequest } from "next/server";
import { GET as joinRoute } from "../../src/app/join/[code]/route";
import { publicWebUrl, viewFromPublished } from "../../src/lib/today/view";
import { serializeJsonLd, jsonLdFor } from "../../src/lib/discovery/jsonld";
import { buildEntityIndex } from "../../src/lib/discovery/entities";
import { everyTypeLive } from "../../src/lib/discovery/flags";
import { opp, testSource } from "../../src/lib/discovery/testing";
import { handleApiRequest, API_PREFIX } from "../../src/lib/discovery/api";

/** Security review PUB-08 / PUB-09 and the rendering checks that need no database: stored link schemes, JSON-LD breakouts, public API field leakage, invite-link limits. */
const SITE = "https://providia.test";

test.describe("PUB-08: only web addresses become links", () => {
  test("publicWebUrl accepts http(s) addresses and rejects every other scheme and anything that could leave an attribute", () => {
    for (const ok of ["https://official.example.org/apply?x=1&y=2", "http://old-agency.example.gov/apply"]) expect(publicWebUrl(ok), ok).toBe(true);
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "//evil.example", "https://a.example/ b", 'https://a.example/"onmouseover="x', "https://a.example/<script>", "ftp://a.example", " https://a.example", "", null, 5, "https://" + "a".repeat(600)]) {
      expect(publicWebUrl(bad), String(bad)).toBe(false);
    }
  });

  test("a stored javascript: official source never reaches the page model", () => {
    const view = viewFromPublished(
      { slug: "s", kind: "newsroom_item", franchise: null, title: "t", summary: "s", blocks: [], updatedOn: "2026-03-01", editionDate: "2026-03-01", version: 1, sources: [
        { source_type: "official_url", ref: "https://official.example.org/apply" }, { source_type: "official_url", ref: "javascript:alert(document.cookie)" }, { source_type: "official_url", ref: "data:text/html;base64,PHNjcmlwdD4=" },
        { source_type: "opportunity_cycle", ref: "x" },
      ] } as never,
      null,
      null,
    );
    expect(view.officialSources).toEqual(["https://official.example.org/apply"]);
  });
});

test.describe("JSON-LD and the public API cannot be used to inject or to read private data", () => {
  const HOSTILE = '</script><script>alert(1)</script>   <!-- "quote" & \\';
  test("serializeJsonLd never emits a closing script tag, a comment opener or a raw line separator, and round-trips", () => {
    const out = serializeJsonLd({ "@context": "https://schema.org", name: HOSTILE, description: `${HOSTILE}${HOSTILE}` });
    expect(out).not.toMatch(/<\/script/i);
    expect(out).not.toContain("<!--");
    expect(out).not.toContain(" ");
    expect(out).not.toContain(" ");
    expect(JSON.parse(out).name).toBe(HOSTILE);
  });

  test("JSON-LD built from an entity with a hostile title is script-safe", () => {
    const index = buildEntityIndex(testSource({ opportunities: [opp({ id: "evil-2026", title: HOSTILE, shortTitle: HOSTILE, summary: HOSTILE, domain: { providerId: "p9", providerSlug: "evil", programmeId: "prog-evil", programmeSlug: "evil", cycleId: "c9", cycleKey: "2026", kind: "scholarship", legacySlug: "evil-2026" } })] }), { isLive: everyTypeLive, siteUrl: SITE });
    const programme = index.byId.get("programme:evil");
    expect(programme).toBeTruthy();
    const ld = jsonLdFor(programme!, index);
    expect(ld).not.toBeNull();
    const out = serializeJsonLd(ld);
    expect(out).not.toMatch(/<\/script/i);
    expect(out).not.toContain("<");
  });

  test("the public API never serialises private, internal or personal fields, for any entity of any collection", () => {
    const index = buildEntityIndex(testSource(), { isLive: everyTypeLive, siteUrl: SITE });
    const headers = { get: () => null };
    const names = Object.keys((handleApiRequest({ url: `${SITE}${API_PREFIX}`, headers }, [], index, everyTypeLive).body as { collections: Array<{ name: string }> }).collections.reduce((a, c) => ({ ...a, [c.name]: 1 }), {}));
    expect(names.length).toBeGreaterThan(8);
    const FORBIDDEN = /scamSignals|scam_signals|internalNote|reviewer|reviewerNote|decided_by|decidedBy|approved_by|email|phone|contact|password|token|secret|api[_-]?key|user_?id|userId|session|ip_?address|learner|evidence_text|motivation/i;
    let seen = 0;
    for (const name of names) {
      for (let page = 1; page <= 20; page++) {
        const r = handleApiRequest({ url: `${SITE}${API_PREFIX}/${name}?page=${page}&page_size=100`, headers }, [name], index, everyTypeLive);
        const body = r.body as { data: unknown[]; meta: { total_pages: number } };
        const text = JSON.stringify(body.data);
        seen += body.data.length;
        // Keys only: values are public prose and may legitimately contain words such as "contact".
        const keys = [...text.matchAll(/"([A-Za-z_][A-Za-z0-9_]*)":/g)].map((m) => m[1]!);
        for (const k of new Set(keys)) expect(k, `${name} field ${k}`).not.toMatch(FORBIDDEN);
        if (page >= body.meta.total_pages) break;
      }
    }
    expect(seen).toBeGreaterThan(10);
  });

  test("pagination abuse is bounded: page_size over the cap, non-numeric, negative and huge pages are 400s, not unbounded reads", () => {
    const index = buildEntityIndex(testSource(), { isLive: everyTypeLive, siteUrl: SITE });
    const headers = { get: () => null };
    for (const q of ["page_size=101", "page_size=0", "page_size=-1", "page_size=1e9", "page=0", "page=-3", "page=1000001", "page=abc", "page=1&page_size=%00", "updated_since=nope", "updated_since=2026-13-45"]) {
      const r = handleApiRequest({ url: `${SITE}${API_PREFIX}/skills?${q}`, headers }, ["skills"], index, everyTypeLive);
      expect(r.status, q).toBe(400);
    }
    const far = handleApiRequest({ url: `${SITE}${API_PREFIX}/skills?page=999999`, headers }, ["skills"], index, everyTypeLive);
    expect(far.status).toBe(200);
    expect((far.body as { data: unknown[] }).data).toEqual([]);
    for (const seg of [["skills", "../../etc/passwd"], ["skills", "%2e%2e"], ["skills", "a".repeat(300)], ["__proto__"], ["constructor"], ["skills", "x", "y"]]) {
      const r = handleApiRequest({ url: `${SITE}${API_PREFIX}/${seg.join("/")}`, headers }, seg, index, everyTypeLive);
      expect([400, 404], seg.join("/")).toContain(r.status);
    }
  });
});

test.describe("PUB-09: invite links cannot be used to redirect elsewhere or to hammer the database", () => {
  const hit = (code: string, ip: string) => joinRoute(new NextRequest(`https://providia.app/join/${code}`, { headers: { "x-real-ip": ip } }), { params: Promise.resolve({ code }) });

  test("the redirect target is always the same-site sign-up page, whatever the code contains", async () => {
    for (const code of ["https://evil.example", "//evil.example", "..%2f..%2fevil", "abcdef1234\r\nSet-Cookie: x=1", "ABCDEF1234", "", "a".repeat(5000), "%00%0d%0a"]) {
      const res = await hit(encodeURIComponent(code), "203.0.113.50");
      expect(res.status, code).toBe(307);
      const loc = new URL(res.headers.get("location")!);
      expect(loc.origin).toBe("https://providia.app");
      expect(loc.pathname).toBe("/signup");
      expect(loc.searchParams.get("ref") ?? "").toMatch(/^[a-z0-9]{0,16}$/);
      expect(res.headers.get("set-cookie") ?? "").not.toMatch(/[\r\n]/);
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  test("a client over the per-minute limit still reaches sign-up, but nothing is counted and no cookie is set", async () => {
    let last = await hit("ABCDEF1234", "203.0.113.77");
    for (let i = 0; i < 125; i++) last = await hit("ABCDEF1234", "203.0.113.77");
    expect(new URL(last.headers.get("location")!).pathname).toBe("/signup");
    expect(new URL(last.headers.get("location")!).searchParams.get("ref")).toBeNull();
    expect(last.headers.get("set-cookie")).toBeNull();
    const other = await hit("ABCDEF1234", "198.51.100.77");
    expect(new URL(other.headers.get("location")!).searchParams.get("ref")).toBe("abcdef1234");
  });
});
