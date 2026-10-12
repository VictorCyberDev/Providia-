import { expect, test } from "@playwright/test";
import { OPPORTUNITIES } from "../../src/data/opportunities";
import {
  cycleKeyOf,
  deriveOpportunityDomain,
  domainSlug,
  opportunityDomainKind,
  programmeSlugOf,
} from "../../src/lib/opportunity-domain.mjs";

test.describe("M2 opportunity domain identity", () => {
  test("recurring cycles share a programme but keep permanent cycle identity", () => {
    const a = deriveOpportunityDomain({
      slug: "gates-cambridge-scholarship-2027",
      title: "Gates Cambridge Scholarship 2027",
      provider: "University of Cambridge",
      type: "scholarship",
    });
    const b = deriveOpportunityDomain({
      slug: "gates-cambridge-scholarship-2028",
      title: "Gates Cambridge Scholarship 2028",
      provider: "University of Cambridge",
      type: "scholarship",
    });

    expect(a.providerId).toBe(b.providerId);
    expect(a.programmeId).toBe(b.programmeId);
    expect(a.programmeSlug).toBe("gates-cambridge-scholarship");
    expect(a.cycleKey).toBe("2027");
    expect(b.cycleKey).toBe("2028");
    expect(a.cycleId).not.toBe(b.cycleId);
  });

  test("cycle ranges and class/cohort suffixes normalize without changing the legacy alias", () => {
    expect(cycleKeyOf({ slug: "erasmus-mundus-example-2027-28" })).toBe("2027-2028");
    expect(programmeSlugOf({ slug: "african-leadership-academy-class-of-2027" })).toBe("african-leadership-academy");
    const x = deriveOpportunityDomain({
      slug: "african-leadership-academy-class-of-2027",
      title: "African Leadership Academy Class of 2027",
      provider: "African Leadership Academy",
    });
    expect(x.legacySlug).toBe("african-leadership-academy-class-of-2027");
    expect(x.cycleId).toBe("cycle:african-leadership-academy-class-of-2027");
  });

  test("cycle parsing is deterministic when title wording mentions another year", () => {
    expect(cycleKeyOf({ slug: "example-programme-2027", title: "Example Programme for 2028" })).toBe("2027");
    expect(cycleKeyOf({ slug: "example-programme", title: "Example Programme 2028" })).toBe("2028");
    expect(cycleKeyOf({ slug: "example-programme-2027", title: "Example Programme 2027/28" })).toBe("2027-2028");
  });

  test("yearless one-off opportunities remain stable and do not invent a year from the deadline", () => {
    const x = deriveOpportunityDomain({
      slug: "global-youth-innovation-challenge",
      title: "Global Youth Innovation Challenge",
      provider: "Example Foundation",
    });
    expect(x.cycleKey).toBe("one-off:global-youth-innovation-challenge");
    expect(x.programmeSlug).toBe("global-youth-innovation-challenge");
  });

  test("provider slugs are stable for accented names and global-safe for non-Latin names", () => {
    expect(domainSlug("Charité – Universitätsemedizin Berlin")).toBe("charite-universitatsemedizin-berlin");
    expect(domainSlug("Tsinghua University’s PBC School of Finance & WeBank")).toBe("tsinghua-university-s-pbc-school-of-finance-webank");

    const x = deriveOpportunityDomain({
      slug: "example-scholarship-2027",
      title: "Example Scholarship 2027",
      provider: "清华大学",
      officialUrl: "https://www.tsinghua.edu.cn/en/example",
    });
    expect(x.providerSlug).toBe("tsinghua-edu-cn");
    expect(x.providerId).toBe("provider:tsinghua-edu-cn");
  });

  test("domain taxonomy is richer than the compatibility opportunity type", () => {
    expect(opportunityDomainKind({ title: "Example Undergraduate Bursary 2027" })).toBe("bursary");
    expect(opportunityDomainKind({ title: "Example Graduate Traineeship 2027" })).toBe("traineeship");
    expect(opportunityDomainKind({ title: "Example Research Fellowship 2027" })).toBe("fellowship");
    expect(opportunityDomainKind({ type: "graduate_program" })).toBe("graduate_programme");
  });

  test("editorial overrides freeze identity when inference is insufficient", () => {
    const x = deriveOpportunityDomain({
      slug: "old-public-url-2027",
      title: "Special Track 2027",
      provider: "Example University",
      domain: {
        providerId: "provider:example-university",
        providerSlug: "example-university",
        programmeId: "programme:example-university:special-track",
        programmeSlug: "special-track",
        cycleId: "cycle:permanent-special-track-2027",
        cycleKey: "2027-intake",
        kind: "scholarship",
      },
    });
    expect(x).toMatchObject({
      programmeId: "programme:example-university:special-track",
      cycleId: "cycle:permanent-special-track-2027",
      cycleKey: "2027-intake",
      legacySlug: "old-public-url-2027",
    });
  });

  test("the generated compatibility catalogue carries one stable domain identity per live listing", () => {
    expect(OPPORTUNITIES.length).toBeGreaterThan(0);
    const cycleIds = new Set<string>();
    const programmeCycles = new Set<string>();

    for (const opportunity of OPPORTUNITIES) {
      expect(opportunity.id).toBe(opportunity.slug);
      expect(opportunity.domain, opportunity.slug).toBeTruthy();
      const domain = opportunity.domain!;
      expect(domain.legacySlug).toBe(opportunity.slug);
      expect(domain.providerId).toMatch(/^provider:/);
      expect(domain.programmeId).toMatch(/^programme:/);
      expect(domain.cycleId).toMatch(/^cycle:/);
      expect(cycleIds.has(domain.cycleId), `duplicate cycle id ${domain.cycleId}`).toBeFalsy();
      cycleIds.add(domain.cycleId);

      const pair = `${domain.programmeId}|${domain.cycleKey}`;
      expect(programmeCycles.has(pair), `duplicate programme cycle ${pair}`).toBeFalsy();
      programmeCycles.add(pair);
    }
  });
});
