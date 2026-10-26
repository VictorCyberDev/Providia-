import { adminDb } from "@/lib/collector/db";
import type { SubmissionStore } from "./indexnow";

/** Server only. Backed by public.discovery_indexnow_submissions (migration 0085): RLS on, no client access, service role only. */
export function supabaseSubmissionStore(): SubmissionStore {
  const db = adminDb();
  return {
    async lastHashes(urls) {
      const out = new Map<string, string>();
      for (let i = 0; i < urls.length; i += 200) {
        const { data, error } = await db.from("discovery_indexnow_submissions").select("url, content_hash").in("url", urls.slice(i, i + 200));
        if (error) throw new Error(`indexnow store read failed: ${error.message}`);
        for (const row of data ?? []) out.set(row.url as string, row.content_hash as string);
      }
      return out;
    },
    async record(rows, submittedAt) {
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await db.from("discovery_indexnow_submissions").upsert(rows.slice(i, i + 500).map((r) => ({ url: r.url, content_hash: r.hash, submitted_at: submittedAt })), { onConflict: "url" });
        if (error) throw new Error(`indexnow store write failed: ${error.message}`);
      }
    },
  };
}
