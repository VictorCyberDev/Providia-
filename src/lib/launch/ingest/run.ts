import { extractJsonLd, jobPostings, recordFromPosting, validateCareerSource, type CareerSource, type CollectedCareerRecord, type RejectReason } from "@/domain/launch/ingest";
import { parseCareerBlock } from "@/domain/launch/requirements";
import { parseRobots, robotsDecision, type RobotsOutcome } from "@/domain/launch/robots";

/**
 * Runs the career adapter over configured sources. Network and storage are injected, so tests use fixtures and production passes the
 * SSRF-safe fetcher and the collector table (see runtime.ts). Every stored record goes into collected_opportunities exactly like the
 * existing collector's: the same domain sync, the same verification and the same M12 recheck path (docs/SOURCE_NETWORK.md).
 */
export type FetchOutcome = { kind: "ok"; status: number; finalUrl: string; body: string } | { kind: "failed"; reason: string };
export type PageFetcher = (url: string) => Promise<FetchOutcome>;

export interface ExistingKeys {
  official: Set<string>;
  title: Set<string>;
  slugs: Set<string>;
}
export interface CollectedRow {
  slug: string;
  status: "live";
  record: CollectedCareerRecord;
  official_key: string;
  title_key: string;
  deadline: string;
}
export interface IngestSink {
  existingKeys(): Promise<ExistingKeys>;
  insert(row: CollectedRow): Promise<{ ok: true } | { ok: false; reason: string }>;
}

export interface IngestDeps {
  fetchPage: PageFetcher;
  sink: IngestSink;
  today: string;
  /** The product token robots.txt rules are matched against. */
  agent: string;
  officialKey: (url: string) => string;
  titleKey: (title: string) => string;
  /** Cap on pages fetched per source per run. */
  maxPagesPerSource?: number;
}

export type Skip = RejectReason | "robots-disallowed" | "robots-unreachable" | "fetch-failed" | "http-error" | "no-job-posting" | "page-left-source-host" | "duplicate" | "career-block-invalid" | "storage-error" | "source-invalid";
export interface IngestReport {
  sources: number;
  pages: number;
  added: string[];
  skipped: Array<{ source: string; url: string; reason: Skip; detail?: string }>;
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

async function robotsFor(host: string, fetchPage: PageFetcher): Promise<RobotsOutcome> {
  const r = await fetchPage(`https://${host}/robots.txt`);
  if (r.kind === "failed") return { kind: "unreachable" };
  if (r.status >= 500 || r.status < 200) return { kind: "unreachable" };
  if (r.status >= 400) return { kind: "none" };
  return { kind: "rules", rules: parseRobots(r.body) };
}

export async function ingestCareerSources(sources: CareerSource[], deps: IngestDeps): Promise<IngestReport> {
  const report: IngestReport = { sources: 0, pages: 0, added: [], skipped: [] };
  const keys = await deps.sink.existingKeys();
  const robots = new Map<string, RobotsOutcome>();

  for (const source of sources) {
    const problems = validateCareerSource(source);
    if (problems.length) {
      report.skipped.push({ source: source.id, url: "", reason: "source-invalid", detail: problems.join("; ") });
      continue;
    }
    report.sources++;
    const hosts = new Set([...source.pages, source.listingUrl].map(hostOf));
    for (const url of source.pages.slice(0, deps.maxPagesPerSource ?? 25)) {
      const skip = (reason: Skip, detail?: string) => report.skipped.push({ source: source.id, url, reason, ...(detail ? { detail } : {}) });
      const host = hostOf(url);
      if (!robots.has(host)) robots.set(host, await robotsFor(host, deps.fetchPage));
      const path = (() => {
        const u = new URL(url);
        return `${u.pathname}${u.search}`;
      })();
      const decision = robotsDecision(robots.get(host)!, deps.agent, path);
      if (!decision.allowed) {
        skip(robots.get(host)!.kind === "unreachable" ? "robots-unreachable" : "robots-disallowed", decision.why);
        continue;
      }

      const page = await deps.fetchPage(url);
      report.pages++;
      if (page.kind === "failed") {
        skip("fetch-failed", page.reason);
        continue;
      }
      if (page.status < 200 || page.status >= 400) {
        skip("http-error", `HTTP ${page.status}`);
        continue;
      }
      // After redirects the page must still be on the source's own hosts (the fetcher already refuses private addresses).
      if (!hosts.has(hostOf(page.finalUrl))) {
        skip("page-left-source-host", hostOf(page.finalUrl));
        continue;
      }
      const postings = jobPostings(extractJsonLd(page.body));
      if (!postings.length) {
        skip("no-job-posting");
        continue;
      }
      for (const posting of postings.slice(0, 5)) {
        const mapped = recordFromPosting(posting, { source, pageUrl: page.finalUrl, today: deps.today });
        if (!mapped.ok) {
          skip(mapped.reason);
          continue;
        }
        const rec = mapped.record;
        // The record must parse cleanly under the same model the app reads it with.
        const parsed = parseCareerBlock(rec.career);
        if (parsed.errors.length) {
          skip("career-block-invalid", parsed.errors.join("; "));
          continue;
        }
        const official = deps.officialKey(rec.officialUrl);
        const title = deps.titleKey(rec.title);
        if (keys.official.has(official) || keys.slugs.has(rec.slug) || keys.title.has(title)) {
          skip("duplicate");
          continue;
        }
        const res = await deps.sink.insert({ slug: rec.slug, status: "live", record: rec, official_key: official, title_key: title, deadline: rec.deadline });
        if (!res.ok) {
          skip("storage-error", res.reason);
          continue;
        }
        keys.official.add(official);
        keys.slugs.add(rec.slug);
        keys.title.add(title);
        report.added.push(rec.slug);
      }
    }
  }
  return report;
}
