import { expect, test } from "@playwright/test";
import { buildEntityIndex, type DiscoverySource } from "../../src/lib/discovery/entities";
import { jsonLdFor, validateJsonLd } from "../../src/lib/discovery/jsonld";
import { relatedLinks } from "../../src/lib/discovery/related-links";
import { opp, TEST_TODAY } from "../../src/lib/discovery/testing";
import { canonicalPathFor } from "../../src/lib/discovery/urls";
import { SITE_URL } from "../../src/lib/config";
import { getOpportunities } from "../../src/data";
import { listProviders, paginateProviders, parsePageParam, providerFor, sourceHealthSentence, summariseSources } from "../../src/lib/sources/providers";

const source = (opportunities: DiscoverySource["opportunities"]): DiscoverySource => ({ today: TEST_TODAY, opportunities, guides: [], frameworks: [], courses: [], paths: [] });
const index = (opportunities: DiscoverySource["opportunities"]) => buildEntityIndex(source(opportunities), { isLive: () => true });

const domain = (provider: string, programme: string, cycleKey: string, id: string) => ({
  providerId: `provider:${provider}`, providerSlug: provider, programmeId: `programme:${provider}:${programme}`, programmeSlug: `${provider}-${programme}`,
  cycleId: `cycle:${id}`, cycleKey, kind: "grant" as const, legacySlug: id,
});

const FIXTURE = [
  opp({ id: "alpha-grant-2026", provider: "Alpha Trust", deadline: "2026-12-01", lastVerified: "2026-10-18", domain: domain("alpha-trust", "grant", "2026", "alpha-grant-2026") }),
  opp({ id: "alpha-grant-2025", provider: "Alpha Trust", deadline: "2025-12-01", lastVerified: "2025-10-18", domain: domain("alpha-trust", "grant", "2025", "alpha-grant-2025") }),
  opp({ id: "alpha-fellowship-2026", provider: "Alpha Trust", deadline: "2026-10-30", lastVerified: "2026-10-01", domain: domain("alpha-trust", "fellowship", "2026", "alpha-fellowship-2026") }),
  opp({ id: "beta-award-2026", provider: "Beta Council", deadline: "2026-09-01", lastVerified: "2026-08-20", domain: domain("beta-council", "award", "2026", "beta-award-2026") }),
  opp({ id: "scam-offer", provider: "Gamma Quick Cash", trust: "warning", scamSignals: ["asks-payment"] }),
];

test.describe("provider pages: model", () => {
  test("providers come from the canonical entity index, sorted by name, with their canonical path", () => {
    const list = listProviders(index(FIXTURE));
    expect(list.map((p) => p.name)).toEqual(["Alpha Trust"]);
    expect(list[0].path).toBe(canonicalPathFor("provider", list[0].slug));
    expect(list[0].path).toMatch(/^\/providers\/[a-z0-9-]+$/);
  });

  test("a warning listing never makes a provider page", () => {
    const list = listProviders(index(FIXTURE));
    expect(list.some((p) => /gamma/i.test(p.name))).toBe(false);
    const warningProfile = providerFor(index(FIXTURE), "gamma-quick-cash");
    expect(warningProfile).not.toBeNull();
    expect(warningProfile!.entity.indexable).toBe(false);
    expect(warningProfile!.programmes).toEqual([]);
  });

  test("thin-page rule: an unknown provider, or one with no listed programme, has no page", () => {
    const idx = index(FIXTURE);
    expect(providerFor(idx, "does-not-exist")).toBeNull();
    expect(providerFor(idx, "../etc/passwd")).toBeNull();
    expect(providerFor(index([]), "alpha-trust")).toBeNull();
    expect(listProviders(index([]))).toEqual([]);
    // an entity with no programme relationship (no live programmes) is also thin
    const noProgrammes = buildEntityIndex(source(FIXTURE), { isLive: (e) => e.type === "provider" });
    const reviewPage = providerFor(noProgrammes, "alpha-trust");
    expect(reviewPage).not.toBeNull();
    expect(reviewPage!.entity.indexable).toBe(false);
    expect(reviewPage!.programmes).toEqual([]);
  });

  test("programmes carry their real status, deadline and cycle count; open first, then soonest deadline", () => {
    const found = providerFor(index(FIXTURE), "alpha-trust")!;
    const list = found.programmes;
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list[0].status).toBe("open");
    const grant = list.find((p) => p.slug === "alpha-trust-grant")!;
    expect(grant.cycleCount).toBe(2);
    expect(grant.statusText).toMatch(/^Open\. Deadline 1 Dec 2026$/);
    const beta = providerFor(index(FIXTURE), "beta-council")!.programmes[0];
    expect(beta.status).toBe("closed");
    expect(beta.statusText).toBe("Closed 1 Sep 2026");
    const statuses = list.map((p) => p.status);
    const rank = { open: 0, upcoming: 1, closed: 2 } as const;
    expect([...statuses].sort((a, b) => rank[a] - rank[b])).toEqual(statuses);
  });

  test("an upcoming programme says when it opens", () => {
    const idx = index([opp({ id: "soon-grant-2026", provider: "Soon Org", opens: "2026-11-15", deadline: "2027-01-31" })]);
    const p = providerFor(idx, "soon-org")!.programmes[0];
    expect(p.status).toBe("upcoming");
    expect(p.statusText).toBe("Opens 15 Nov 2026");
  });

  test("the programme links on the page are exactly the relationship links crawlers get", () => {
    const idx = index(FIXTURE);
    const found = providerFor(idx, "alpha-trust")!;
    const links = relatedLinks(found.entity, SITE_URL).find((g) => g.rel === "programme")!.links.map((l) => l.href).sort();
    expect(links).toEqual(found.programmes.map((p) => p.path).sort());
  });

  test("JSON-LD restates only what the record says: no partner, endorsement, rating or offer claims", () => {
    const idx = index(FIXTURE);
    const entity = providerFor(idx, "alpha-trust")!.entity;
    const ld = jsonLdFor(entity, idx)!;
    expect(validateJsonLd(ld, { url: entity.canonicalUrl, siteUrl: idx.siteUrl })).toEqual([]);
    const text = JSON.stringify(ld);
    for (const bad of ["aggregateRating", "review", "offers", "funder", "sponsor", "member", "partner", "award"]) expect(text).not.toContain(bad);
    expect(entity.provenance.statement).toMatch(/does not imply endorsement/);
    expect(entity.summary).not.toMatch(/partner|endorsement|accreditation/i);
  });

  test("the shipped catalogue produces provider pages whose every programme resolves", () => {
    const idx = index(getOpportunities());
    const list = listProviders(idx);
    expect(list.every((provider) => provider.programmeCount >= 2)).toBe(true);
    for (const p of list.slice(0, 50)) {
      const found = providerFor(idx, p.slug);
      expect(found, p.slug).not.toBeNull();
      expect(found!.programmes.length, p.slug).toBeGreaterThan(0);
      expect(p.programmeCount).toBe(found!.programmes.length);
    }
  });
});

test.describe("provider pages: pagination", () => {
  const items = Array.from({ length: 53 }, (_, i) => i);
  test("pages clamp and never go empty", () => {
    expect(paginateProviders(items, 1, 24)).toMatchObject({ page: 1, pages: 3, from: 1, to: 24, total: 53 });
    expect(paginateProviders(items, 3, 24)).toMatchObject({ page: 3, from: 49, to: 53 });
    expect(paginateProviders(items, 99, 24).page).toBe(3);
    expect(paginateProviders(items, 0, 24).page).toBe(1);
    expect(paginateProviders(items, -4, 24).page).toBe(1);
    expect(paginateProviders([], 1, 24)).toMatchObject({ page: 1, pages: 1, from: 0, to: 0, items: [] });
  });
  test("the page parameter accepts only a small positive integer", () => {
    expect(parsePageParam("2")).toBe(2);
    for (const bad of [undefined, "", "0", "-1", "1e3", "abc", "2.5", "99999", "2; drop"]) expect(parsePageParam(bad as string | undefined), String(bad)).toBe(1);
    expect(parsePageParam(["3", "4"])).toBe(3);
  });
});

test.describe("provider pages: source health summary", () => {
  test("unknown stays unknown", () => {
    expect(summariseSources([], [])).toBeNull();
    expect(sourceHealthSentence(null)).toBe("We do not have source checks recorded for this organiser yet.");
  });

  test("counts reachable, unreachable, moved and never-checked sources in plain words", () => {
    const s = summariseSources(
      [
        { id: 1, status: "active", last_checked_at: "2026-10-19T08:00:00Z" },
        { id: 2, status: "active", last_checked_at: "2026-10-18T08:00:00Z" },
        { id: 3, status: "active", last_checked_at: "2026-10-10T08:00:00Z" },
        { id: 4, status: "active", last_checked_at: null },
        { id: 5, status: "redirected", last_checked_at: "2026-10-01T08:00:00Z" },
      ],
      [
        { source_id: 1, health_state: "healthy" },
        { source_id: 2, health_state: "restored" },
        { source_id: 3, health_state: "unavailable" },
        { source_id: 5, health_state: "redirected" },
      ],
    )!;
    expect(s).toMatchObject({ total: 5, reachable: 3, unreachable: 1, other: 1, neverChecked: 1, lastChecked: "2026-10-19" });
    const sentence = sourceHealthSentence(s);
    expect(sentence).toContain("We track 5 official pages");
    expect(sentence).toContain("3 of 5 loaded at the latest check.");
    expect(sentence).toContain("1 page could not be reached recently.");
    expect(sentence).toContain("1 page has not been checked yet.");
    expect(sentence).not.toMatch(/verif/i);
  });
});
