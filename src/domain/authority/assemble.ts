import { sha256Hex, stableStringify } from "./tokens";
import type { AssetDraft, FactSnapshot } from "./types";

/** Hash of everything that is public about the asset. Equal hash = nothing to republish. */
export function contentHash(draft: AssetDraft): string {
  return sha256Hex(
    stableStringify({
      slug: draft.slug, kind: draft.kind, franchise: draft.franchise, entityKey: draft.entityKey, topicKey: draft.topicKey, editionDate: draft.editionDate,
      headline: draft.headline, summary: draft.summary, blocks: draft.blocks, links: draft.links,
      facts: draft.facts.map((f) => [f.ref, f.fingerprint]),
    }),
  );
}

/** Plain-text/markdown rendering of the asset, stored as the version body (and used by channel compilers). */
export function renderBody(draft: AssetDraft): string {
  const out: string[] = [`# ${draft.headline.text}`, "", draft.summary.text, ""];
  for (const b of draft.blocks) {
    out.push(`## ${b.heading.text}`);
    if (b.intro) out.push("", b.intro.text);
    for (const r of b.rows) {
      const cells = Object.entries(r.cells).filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${k}: ${v}`);
      out.push(`- ${cells.join(" | ")}${r.path ? ` (${r.path})` : ""}`);
    }
    out.push("");
  }
  return out.join("\n").trim();
}

/** Every claim in the asset, flattened, for storage next to the version (so a reviewer can see what it asserts and why). */
export function claimsOf(draft: AssetDraft): Array<{ id: string; text: string; traces: string[] }> {
  const segs = [draft.headline, draft.summary, ...draft.blocks.flatMap((b) => (b.intro ? [b.intro] : []))];
  const rows = draft.blocks.flatMap((b, bi) => b.rows.map((r, ri) => ({ id: `${b.id}:row:${ri}`, text: Object.values(r.cells).filter((v) => v !== null && v !== "").join(" | "), traces: r.refs, bi })));
  return [
    ...segs.filter((s) => s.kind === "claim").map((s) => ({ id: s.id, text: s.text, traces: s.traces })),
    ...rows.map(({ id, text, traces }) => ({ id, text, traces })),
  ];
}

export interface SourceRecord {
  source_type: "opportunity_cycle" | "official_url" | "internal_page" | "change_event" | "career_framework" | "verified_fact";
  ref: string;
  url?: string;
  note?: string;
}

/** Where the asset's facts come from, in the shape growth_content_sources stores. Grounding types are always present when a real fact is. */
export function deriveSources(facts: readonly FactSnapshot[], siteUrl = ""): SourceRecord[] {
  const out = new Map<string, SourceRecord>();
  const put = (r: SourceRecord) => out.set(`${r.source_type}|${r.ref}`, r);
  for (const f of facts) {
    if (f.kind === "opportunity_fact" && f.cycleId) put({ source_type: "opportunity_cycle", ref: f.cycleId });
    if (f.kind === "change_event") put({ source_type: "change_event", ref: f.ref });
    if (f.kind === "career_framework") put({ source_type: "career_framework", ref: f.ref });
    if (f.cycleId && (f.kind === "change_event" || f.kind === "opportunity_fact")) put({ source_type: "verified_fact", ref: f.ref });
    if (f.sourceUrl && /^https:\/\//.test(f.sourceUrl)) put({ source_type: "official_url", ref: f.sourceUrl, url: f.sourceUrl });
    // Authored curriculum (framework entries, courses, paths, simulations) is grounded in Providia's own authored record: its page when
    // it has a public one, otherwise the record's own ref (a path or a framework entry has no page of its own yet).
    if (["career_framework", "course", "path", "simulation"].includes(f.kind)) put({ source_type: "internal_page", ref: f.path ?? f.ref, url: f.path && siteUrl ? `${siteUrl}${f.path}` : undefined });
  }
  return [...out.values()].sort((a, b) => `${a.source_type}|${a.ref}`.localeCompare(`${b.source_type}|${b.ref}`));
}

/** The exact argument of the authority_persist_asset SQL function. */
export function persistPayload(draft: AssetDraft, opts: { siteUrl?: string; publish?: boolean } = {}) {
  const claims = claimsOf(draft);
  return {
    slug: draft.slug,
    kind: draft.kind,
    title: draft.headline.text,
    summary: draft.summary.text,
    body: renderBody(draft),
    entity_key: draft.entityKey,
    topic_key: draft.topicKey,
    franchise: draft.franchise,
    edition_date: draft.editionDate,
    content_hash: contentHash(draft),
    compiler: "authority/1",
    publish: opts.publish ?? true,
    blocks: draft.blocks,
    claims,
    fact_refs: draft.facts.map((f) => ({ ref: f.ref, kind: f.kind, fingerprint: f.fingerprint, checked_at: f.checkedAt })),
    sources: deriveSources(draft.facts, opts.siteUrl),
    links: draft.links,
  };
}
