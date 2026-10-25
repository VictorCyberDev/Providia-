import { expect, test } from "@playwright/test";
import { cleanPageUrl, countryCodeOf, extractJsonLd, jobPostings, parseRobots, recordFromPosting, robotsAllows, robotsDecision, validateCareerSource, parseCareerBlock, type CareerSource } from "../../src/domain/launch";
import { ingestCareerSources, type CollectedRow, type ExistingKeys, type FetchOutcome, type IngestSink } from "../../src/lib/launch/ingest/run";
import { CAREER_SOURCES } from "../../src/lib/launch/ingest/sources";
import { runCareerIngest } from "../../src/lib/launch/ingest/runtime";

/**
 * Fixtures only. Nothing here is a real posting and nothing here is shipped: the adapter is exercised against inline HTML that
 * imitates what an employer's own page publishes. No live career source is connected (see docs/LAUNCH.md).
 */
const TODAY = "2026-10-25";
const source: CareerSource = {
  id: "acme-labs",
  provider: "Acme Labs Ltd",
  pages: ["https://careers.acmelabs.org/graduate-engineer-2027", "https://careers.acmelabs.org/summer-intern-2027"],
  listingUrl: "https://careers.acmelabs.org/",
  allowJobs: false,
  permission: { checkedOn: TODAY, basis: "Fixture source for tests: terms permit reading public postings and robots.txt allows the paths." },
};

const posting = (over: Record<string, unknown> = {}) => ({
  "@context": "https://schema.org",
  "@type": "JobPosting",
  title: "Summer Software Engineering Internship 2027",
  description: "<p>SECRET-DESCRIPTION-TEXT that must not be copied into our record.</p>",
  hiringOrganization: { "@type": "Organization", name: "Acme Labs Ltd" },
  employmentType: "INTERN",
  validThrough: "2026-12-15T23:59:00Z",
  jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: "Lagos", addressCountry: "NG" } },
  educationRequirements: { "@type": "EducationalOccupationalCredential", credentialCategory: "bachelor degree" },
  experienceRequirements: { "@type": "OccupationalExperienceRequirements", monthsOfExperience: 6 },
  baseSalary: { "@type": "MonetaryAmount", currency: "NGN", value: { "@type": "QuantitativeValue", value: 123456, unitText: "MONTH" } },
  skills: "Python; SQL",
  ...over,
});
const html = (...nodes: unknown[]) => `<html><head>${nodes.map((n) => `<script type="application/ld+json">${JSON.stringify(n)}</script>`).join("\n")}</head><body>x</body></html>`;
const ctx = { source, pageUrl: "https://careers.acmelabs.org/summer-intern-2027?utm_source=x", today: TODAY };

test.describe("JSON-LD extraction", () => {
  test("reads every block, flattens @graph, and ignores invalid JSON instead of repairing it", () => {
    const page = `<script type="application/ld+json">{ not json</script>${html({ "@graph": [posting(), { "@type": "Organization", name: "x" }] }, [posting({ title: "Second" })])}`;
    const found = jobPostings(extractJsonLd(page));
    expect(found.map((p) => p.title)).toEqual(["Summer Software Engineering Internship 2027", "Second"]);
  });
  test("a page with no JobPosting yields nothing", () => {
    expect(jobPostings(extractJsonLd(html({ "@type": "Organization", name: "Acme" })))).toEqual([]);
  });
});

test.describe("mapping a posting to a record: only what the page states", () => {
  test("a complete internship posting yields a typed record whose career block parses cleanly", () => {
    const r = recordFromPosting(posting(), ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rec = r.record;
    expect(rec.domain.kind).toBe("internship");
    expect(rec.deadline).toBe("2026-12-15");
    expect(rec.officialUrl).toBe("https://careers.acmelabs.org/summer-intern-2027");
    expect(rec.sources).toEqual([rec.officialUrl, "https://careers.acmelabs.org/"]);
    expect(rec.hostCountry).toBe("NG");
    expect(rec.levels).toEqual(["undergraduate"]);
    const parsed = parseCareerBlock(rec.career);
    expect(parsed.errors).toEqual([]);
    expect(parsed.value.location).toEqual({ state: "known", value: { mode: "in_person", countries: ["NG"], place: "Lagos" } });
    expect(parsed.value.degree).toEqual({ state: "known", value: { minLevel: "undergraduate", status: "completed" } });
    expect(parsed.value.experience).toEqual({ state: "known", value: { minMonths: 6 } });
    expect(parsed.value.compensation).toEqual({ state: "known", value: { paid: true } });
  });

  test("what the page does not state stays unknown: skills, work authorization, languages are never inferred", () => {
    const r = recordFromPosting(posting(), ctx);
    if (!r.ok) throw new Error("expected ok");
    const parsed = parseCareerBlock(r.record.career).value;
    expect(parsed.skills.state).toBe("unknown");
    expect(parsed.workAuthorization.state).toBe("unknown");
    expect(parsed.languages.state).toBe("unknown");
    // the stated skill text is kept for an editor to map, never used to match
    expect(parsed.statedSkillsText).toBe("Python; SQL");
  });

  test("a bare posting records only title, organisation and closing date: every career fact is unknown", () => {
    const bare = { "@type": "JobPosting", title: "Graduate Programme 2027", hiringOrganization: { name: "Acme Labs Ltd" }, validThrough: "2027-01-31" };
    const r = recordFromPosting(bare, ctx);
    if (!r.ok) throw new Error(r.reason);
    expect(r.record.domain.kind).toBe("graduate_programme");
    expect(r.record.career).toEqual({});
    expect(r.record.levels).toEqual([]);
    expect(r.record.requirements).toEqual([]);
  });

  test("no figure and no prose is copied: the salary amount and the description text are absent from the record", () => {
    const r = recordFromPosting(posting(), ctx);
    if (!r.ok) throw new Error("expected ok");
    const text = JSON.stringify(r.record);
    expect(text).not.toContain("123456");
    expect(text).not.toContain("SECRET-DESCRIPTION-TEXT");
    expect(r.record.summary).toContain("Internship at Acme Labs Ltd in Lagos");
  });

  test("remote is claimed only when the posting says TELECOMMUTE; a physical location is in_person, never upgraded to on_site or hybrid", () => {
    const physical = recordFromPosting(posting(), ctx);
    if (!physical.ok) throw new Error("expected ok");
    expect((parseCareerBlock(physical.record.career).value.location as { value: { mode: string } }).value.mode).toBe("in_person");

    const remote = recordFromPosting(posting({ jobLocation: undefined, jobLocationType: "TELECOMMUTE" }), ctx);
    if (!remote.ok) throw new Error("expected ok");
    expect(parseCareerBlock(remote.record.career).value.location).toEqual({ state: "known", value: { mode: "remote", countries: [] } });

    const restricted = recordFromPosting(posting({ jobLocation: undefined, jobLocationType: "TELECOMMUTE", applicantLocationRequirements: [{ "@type": "Country", name: "NG" }, { "@type": "Country", name: "Ghana" }] }), ctx);
    if (!restricted.ok) throw new Error("expected ok");
    expect(parseCareerBlock(restricted.record.career).value.location).toEqual({ state: "known", value: { mode: "remote", countries: ["NG", "GH"] } });

    const unresolved = recordFromPosting(posting({ jobLocation: undefined, jobLocationType: "TELECOMMUTE", applicantLocationRequirements: [{ "@type": "Country", name: "Narnia" }] }), ctx);
    if (!unresolved.ok) throw new Error("expected ok");
    expect(unresolved.record.career.location).toBeUndefined();

    const noLocation = recordFromPosting(posting({ jobLocation: undefined }), ctx);
    if (!noLocation.ok) throw new Error("expected ok");
    expect(noLocation.record.career.location).toBeUndefined();
  });

  test("country names resolve only exactly; nothing is guessed", () => {
    expect(countryCodeOf("ng")).toBe("NG");
    expect(countryCodeOf("Nigeria")).toBe("NG");
    expect(countryCodeOf("Nigerian")).toBeNull();
    expect(countryCodeOf("Lagos")).toBeNull();
    expect(countryCodeOf({ name: "Ghana" })).toBe("GH");
  });

  test("unpaid is stated only for VOLUNTEER; no salary object and no volunteer type leaves pay unknown", () => {
    const vol = recordFromPosting(posting({ baseSalary: undefined, employmentType: ["VOLUNTEER", "INTERN"] }), ctx);
    if (!vol.ok) throw new Error("expected ok");
    expect(parseCareerBlock(vol.record.career).value.compensation).toEqual({ state: "known", value: { paid: false } });
    const unknown = recordFromPosting(posting({ baseSalary: undefined }), ctx);
    if (!unknown.ok) throw new Error("expected ok");
    expect(unknown.record.career.compensation).toBeUndefined();
  });

  test("kinds: apprenticeship, traineeship and graduate programme from the title; jobs only for a source configured for them", () => {
    const kind = (title: string, src = source, extra: Record<string, unknown> = {}) => {
      const r = recordFromPosting(posting({ title, employmentType: "FULL_TIME", ...extra }), { ...ctx, source: src });
      return r.ok ? r.record.domain.kind : r.reason;
    };
    expect(kind("Software Apprenticeship")).toBe("apprenticeship");
    expect(kind("Engineering Trainee Scheme")).toBe("traineeship");
    expect(kind("Graduate Programme 2027")).toBe("graduate_programme");
    expect(kind("Senior Data Engineer")).toBe("kind-not-supported");
    expect(kind("Senior Data Engineer", { ...source, allowJobs: true })).toBe("job");
  });

  test("rejections: no closing date, unreadable date, closed or closing within two days, another organisation, no title, http page", () => {
    const reason = (over: Record<string, unknown>, pageUrl = ctx.pageUrl) => {
      const r = recordFromPosting(posting(over), { ...ctx, pageUrl });
      return r.ok ? "ok" : r.reason;
    };
    expect(reason({ validThrough: undefined })).toBe("no-closing-date");
    expect(reason({ validThrough: "31st of December" })).toBe("closing-date-unreadable");
    expect(reason({ validThrough: "2026-10-01" })).toBe("closed-or-closing-soon");
    expect(reason({ validThrough: "2026-10-26" })).toBe("closed-or-closing-soon");
    expect(reason({ validThrough: "2026-10-27" })).toBe("ok");
    expect(reason({ hiringOrganization: { name: "Some Other Company" } })).toBe("organisation-differs-from-source");
    expect(reason({ title: undefined })).toBe("no-title");
    expect(reason({}, "http://careers.acmelabs.org/x")).toBe("bad-page-url");
  });

  test("tracking parameters are dropped so the page key is stable", () => {
    expect(cleanPageUrl("https://a.org/x?utm_source=1&id=7#top")).toBe("https://a.org/x?id=7");
    expect(cleanPageUrl("http://a.org/x")).toBeNull();
  });
});

test.describe("source configuration is validated", () => {
  test("a source must be https, on its own hosts, and record why fetching is permitted", () => {
    expect(validateCareerSource(source)).toEqual([]);
    expect(validateCareerSource({ ...source, pages: ["http://careers.acmelabs.org/x"] }).join(" ")).toContain("not https");
    expect(validateCareerSource({ ...source, permission: { checkedOn: TODAY, basis: "ok" } }).join(" ")).toContain("permission.basis");
    expect(validateCareerSource({ ...source, permission: { checkedOn: "yesterday", basis: source.permission.basis } }).join(" ")).toContain("checkedOn");
    expect(validateCareerSource({ ...source, pages: ["https://a.org/1", "https://b.org/2", "https://c.org/3"] }).join(" ")).toContain("own hosts");
    expect(validateCareerSource({ ...source, pages: ["https://user:pw@careers.acmelabs.org/x"] }).join(" ")).toContain("credentials");
  });
  test("no live career source is connected, and any configured one must validate", () => {
    expect(CAREER_SOURCES).toEqual([]);
    for (const s of CAREER_SOURCES) expect(validateCareerSource(s)).toEqual([]);
  });
  test("with no source configured the production runner does nothing and says so", async () => {
    const r = await runCareerIngest();
    expect(r).toMatchObject({ sources: 0, pages: 0, added: [], note: "no career source is configured" });
  });
});

test.describe("robots.txt", () => {
  const rules = parseRobots(`# comment
User-agent: *
Disallow: /private/
Disallow: /*.pdf$
Allow: /private/open/

User-agent: ProvidiaBot
Disallow: /blocked/
`);
  test("the most specific rule wins, allow wins a tie, wildcards and end anchors work, comments are ignored", () => {
    const star = parseRobots("User-agent: *\nDisallow: /private/\nDisallow: /*.pdf$\nAllow: /private/open/\n");
    expect(robotsAllows(star, "anybot", "/jobs/1")).toBe(true);
    expect(robotsAllows(star, "anybot", "/private/x")).toBe(false);
    expect(robotsAllows(star, "anybot", "/private/open/x")).toBe(true);
    expect(robotsAllows(star, "anybot", "/files/a.pdf")).toBe(false);
    expect(robotsAllows(star, "anybot", "/files/a.pdf?x=1")).toBe(true);
    expect(robotsAllows(parseRobots("User-agent: *\nAllow: /a\nDisallow: /a\n"), "x", "/a")).toBe(true);
  });
  test("a group naming our agent replaces the wildcard group", () => {
    expect(robotsAllows(rules, "providiabot", "/blocked/x")).toBe(false);
    expect(robotsAllows(rules, "providiabot", "/private/x")).toBe(true);
    expect(robotsAllows(rules, "otherbot", "/private/x")).toBe(false);
  });
  test("an empty Disallow allows everything; a full Disallow blocks everything", () => {
    expect(robotsAllows(parseRobots("User-agent: *\nDisallow:\n"), "x", "/anything")).toBe(true);
    expect(robotsAllows(parseRobots("User-agent: *\nDisallow: /\n"), "x", "/anything")).toBe(false);
  });
  test("decisions: unreachable robots.txt blocks, a missing one allows", () => {
    expect(robotsDecision({ kind: "unreachable" }, "x", "/a").allowed).toBe(false);
    expect(robotsDecision({ kind: "none" }, "x", "/a").allowed).toBe(true);
  });
});

/* ---------------- the runner, with a fake network and an in-memory sink ---------------- */

function harness(pages: Record<string, FetchOutcome>, existing: Partial<ExistingKeys> = {}) {
  const fetched: string[] = [];
  const rows: CollectedRow[] = [];
  const sink: IngestSink = {
    existingKeys: async () => ({ official: new Set(existing.official ?? []), title: new Set(existing.title ?? []), slugs: new Set(existing.slugs ?? []) }),
    insert: async (row) => {
      rows.push(row);
      return { ok: true };
    },
  };
  const deps = {
    fetchPage: async (url: string): Promise<FetchOutcome> => {
      fetched.push(url);
      return pages[url] ?? { kind: "ok", status: 404, finalUrl: url, body: "" };
    },
    sink,
    today: TODAY,
    agent: "providiabot",
    officialKey: (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").toLowerCase(),
    titleKey: (t: string) => t.toLowerCase().replace(/[^a-z]+/g, " ").trim(),
  };
  return { deps, fetched, rows };
}
const ok = (url: string, body: string): FetchOutcome => ({ kind: "ok", status: 200, finalUrl: url, body });
const ROBOTS = "https://careers.acmelabs.org/robots.txt";
const P1 = source.pages[0]!;
const P2 = source.pages[1]!;

test.describe("ingestion runner", () => {
  test("adds a record per valid posting, in the collected_opportunities shape, with the official URL and its keys", async () => {
    const h = harness({ [ROBOTS]: ok(ROBOTS, "User-agent: *\nAllow: /\n"), [P1]: ok(P1, html(posting({ title: "Engineering Graduate Programme 2027", employmentType: "FULL_TIME" }))), [P2]: ok(P2, html(posting())) });
    const r = await ingestCareerSources([source], h.deps);
    expect(r.added.length).toBe(2);
    expect(h.rows.map((x) => x.record.domain.kind).sort()).toEqual(["graduate_programme", "internship"]);
    for (const row of h.rows) {
      expect(row.status).toBe("live");
      expect(row.record.officialUrl.startsWith("https://careers.acmelabs.org/")).toBe(true);
      expect(row.official_key).toBe(h.deps.officialKey(row.record.officialUrl));
      expect(row.deadline).toBe("2026-12-15");
      expect(row.record.sources.length).toBeGreaterThanOrEqual(2);
    }
    expect(r.pages).toBe(2);
  });

  test("robots.txt is honoured: a disallowed page is never fetched; an unreachable robots.txt skips the host; a 404 allows", async () => {
    const blocked = harness({ [ROBOTS]: ok(ROBOTS, "User-agent: *\nDisallow: /summer-intern-2027\n"), [P1]: ok(P1, html(posting({ title: "Graduate Programme 2027" }))), [P2]: ok(P2, html(posting())) });
    const r1 = await ingestCareerSources([source], blocked.deps);
    expect(blocked.fetched).not.toContain(P2);
    expect(r1.skipped.find((s) => s.url === P2)?.reason).toBe("robots-disallowed");
    expect(r1.added.length).toBe(1);

    const down = harness({ [ROBOTS]: { kind: "ok", status: 503, finalUrl: ROBOTS, body: "" }, [P1]: ok(P1, html(posting())) });
    const r2 = await ingestCareerSources([source], down.deps);
    expect(down.fetched).not.toContain(P1);
    expect(r2.skipped.every((s) => s.reason === "robots-unreachable")).toBe(true);
    expect(r2.added).toEqual([]);

    const none = harness({ [P1]: ok(P1, html(posting({ title: "Graduate Programme 2027" }))), [P2]: ok(P2, html(posting())) });
    expect((await ingestCareerSources([source], none.deps)).added.length).toBe(2);
  });

  test("robots.txt is fetched once per host, not once per page", async () => {
    const h = harness({ [P1]: ok(P1, html(posting({ title: "Graduate Programme 2027" }))), [P2]: ok(P2, html(posting())) });
    await ingestCareerSources([source], h.deps);
    expect(h.fetched.filter((u) => u === ROBOTS).length).toBe(1);
  });

  test("a redirect off the source's own hosts is rejected; HTTP errors and failed fetches are skipped with a reason", async () => {
    const h = harness({ [P1]: ok("https://other-site.org/landing", html(posting())), [P2]: { kind: "failed", reason: "timeout" } });
    const r = await ingestCareerSources([source], h.deps);
    expect(r.skipped.find((s) => s.url === P1)?.reason).toBe("page-left-source-host");
    expect(r.skipped.find((s) => s.url === P2)?.reason).toBe("fetch-failed");
    expect(r.added).toEqual([]);
    const err = harness({ [P1]: { kind: "ok", status: 500, finalUrl: P1, body: "" } });
    expect((await ingestCareerSources([{ ...source, pages: [P1] }], err.deps)).skipped[0]?.reason).toBe("http-error");
  });

  test("duplicates (same official page, slug or programme title) are not stored twice, within a run or against what exists", async () => {
    const twice = harness({ [P1]: ok(P1, html(posting(), posting())), [P2]: ok(P2, html(posting())) });
    const r = await ingestCareerSources([source], twice.deps);
    expect(twice.rows.length).toBe(1);
    expect(r.skipped.filter((s) => s.reason === "duplicate").length).toBeGreaterThanOrEqual(1);
    const known = harness({ [P2]: ok(P2, html(posting())) }, { official: new Set(["careers.acmelabs.org/summer-intern-2027"]) });
    const r2 = await ingestCareerSources([{ ...source, pages: [P2] }], known.deps);
    expect(r2.added).toEqual([]);
    expect(r2.skipped[0]?.reason).toBe("duplicate");
  });

  test("a page without a JobPosting, or a posting the mapper rejects, stores nothing and says why", async () => {
    const h = harness({ [P1]: ok(P1, "<html><body>No structured data here</body></html>"), [P2]: ok(P2, html(posting({ validThrough: undefined }))) });
    const r = await ingestCareerSources([source], h.deps);
    expect(r.skipped.map((s) => s.reason).sort()).toEqual(["no-closing-date", "no-job-posting"]);
    expect(h.rows).toEqual([]);
  });

  test("an invalid source is skipped whole and reported; nothing is fetched for it", async () => {
    const h = harness({});
    const r = await ingestCareerSources([{ ...source, permission: { checkedOn: TODAY, basis: "x" } }], h.deps);
    expect(r.skipped[0]?.reason).toBe("source-invalid");
    expect(h.fetched).toEqual([]);
    expect(r.sources).toBe(0);
  });

  test("the page cap bounds how many pages one run fetches per source", async () => {
    const many: CareerSource = { ...source, pages: Array.from({ length: 10 }, (_, i) => `https://careers.acmelabs.org/p${i}`) };
    const h = harness({});
    h.deps.fetchPage = async (u: string) => {
      h.fetched.push(u);
      return { kind: "ok", status: 404, finalUrl: u, body: "" };
    };
    const r = await ingestCareerSources([many], { ...h.deps, maxPagesPerSource: 3 });
    expect(r.pages).toBe(3);
  });

  test("a storage failure is reported and does not stop the run", async () => {
    const h = harness({ [P1]: ok(P1, html(posting({ title: "Graduate Programme 2027" }))), [P2]: ok(P2, html(posting())) });
    let n = 0;
    h.deps.sink.insert = async (row) => {
      if (n++ === 0) return { ok: false, reason: "db down" };
      h.rows.push(row);
      return { ok: true };
    };
    const r = await ingestCareerSources([source], h.deps);
    expect(r.skipped.some((s) => s.reason === "storage-error")).toBe(true);
    expect(r.added.length).toBe(1);
  });
});
