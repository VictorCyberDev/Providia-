import { OPPORTUNITIES } from "@/data/opportunities";
import { adminDb } from "@/lib/collector/db";
import { officialKey, titleKey } from "@/lib/collector/web";
import { DEFAULT_USER_AGENT, safeFetch } from "@/lib/sources/safe-fetch";
import { CAREER_SOURCES } from "./sources";
import { ingestCareerSources, type ExistingKeys, type IngestReport, type IngestSink, type PageFetcher } from "./run";

/** Production wiring: SSRF-safe https fetching, the collector table as the sink. Server only. */
const fetchPage: PageFetcher = async (url) => {
  const res = await safeFetch(url, { timeoutMs: 12_000, maxBytes: 1_500_000, truncate: true, userAgent: DEFAULT_USER_AGENT, maxRetries: 1 });
  if (res.ok) return { kind: "ok", status: res.status, finalUrl: res.finalUrl, body: res.body };
  return { kind: "failed", reason: res.reason };
};

function collectorSink(): IngestSink {
  const db = adminDb();
  return {
    async existingKeys(): Promise<ExistingKeys> {
      const { data } = await db.from("collected_opportunities").select("slug, official_key, title_key");
      const official = new Set<string>(OPPORTUNITIES.map((o) => officialKey(o.officialUrl)));
      const title = new Set<string>(OPPORTUNITIES.map((o) => titleKey(o.title)));
      const slugs = new Set<string>(OPPORTUNITIES.map((o) => o.slug));
      for (const r of data ?? []) {
        official.add(r.official_key as string);
        title.add(r.title_key as string);
        slugs.add(r.slug as string);
      }
      return { official, title, slugs };
    },
    async insert(row) {
      const { error } = await db.from("collected_opportunities").insert(row);
      if (error) return { ok: false, reason: error.message.slice(0, 200) };
      await db.from("collector_state").update({ changed_at: new Date().toISOString() }).eq("id", 1);
      return { ok: true };
    },
  };
}

/** Cron entry (see docs/integration/launch.md). With no configured source it does nothing and says so. */
export async function runCareerIngest(): Promise<IngestReport & { note?: string }> {
  if (!CAREER_SOURCES.length) return { sources: 0, pages: 0, added: [], skipped: [], note: "no career source is configured" };
  return ingestCareerSources(CAREER_SOURCES, { fetchPage, sink: collectorSink(), today: new Date().toISOString().slice(0, 10), agent: "providiabot", officialKey, titleKey });
}

