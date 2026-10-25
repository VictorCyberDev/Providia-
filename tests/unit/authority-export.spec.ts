import { test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { persistPayload } from "../../src/domain/authority/assemble";
import { compileChannel } from "../../src/domain/distribution/channels";
import { toDistributable, type StoredAsset } from "../../src/domain/distribution/distributable";
import { compileNewsroom } from "../../src/domain/today/edition";
import { currentFactIndex } from "../../src/lib/authority/freshness-job";
import { BUSY_DAY, input } from "./authority-fixture";

/**
 * Not a unit test: the TypeScript half of tests/sql/authority-rehearsal.sh. When AUTHORITY_EXPORT=<file> is set it compiles the REAL
 * newsroom and writes a SQL script that pushes every real payload through the database (authority_persist_asset, staleness,
 * today_record_edition, distribution_enqueue/claim/complete) and asserts the outcomes. It proves the real compiler output is accepted
 * by the database backstop and that the two halves agree. Skipped otherwise.
 */
test("export real compiler output as an SQL rehearsal", () => {
  test.skip(!process.env.AUTHORITY_EXPORT, "set AUTHORITY_EXPORT=<file> (done by tests/sql/authority-rehearsal.sh)");
  const inp = input(BUSY_DAY);
  const r = compileNewsroom(inp);
  const drafts = [...r.items.map((i) => i.draft), r.edition.draft];
  const q = (v: unknown) => `$j$${JSON.stringify(v)}$j$::jsonb`;
  const out: string[] = ["\\set ON_ERROR_STOP on", "\\o /dev/null", "begin;", "create temp table _r(slug text, action text, asset_id uuid, version_id uuid);", "create temp table _r2(slug text, action text);"];
  for (const d of drafts) out.push(`insert into _r select '${d.slug}', x->>'action', (x->>'assetId')::uuid, (x->>'versionId')::uuid from (select public.authority_persist_asset(${q(persistPayload(d, { siteUrl: "https://providia.app" }))}) x) q;`);
  for (const d of drafts) out.push(`insert into _r2 select '${d.slug}', x->>'action' from (select public.authority_persist_asset(${q(persistPayload(d, { siteUrl: "https://providia.app" }))}) x) q;`);
  out.push(`do $$ begin
  assert (select count(*) from _r where action = 'created') = ${drafts.length}, 'every real asset is accepted by the database backstop';
  assert (select count(*) from _r2 where action = 'noop') = ${drafts.length}, 'persisting the same compile again is a no-op for every asset';
  assert (select count(*) from growth_content_versions where status = 'published' and compiler = 'authority/1') = ${drafts.length}, 'one published version each';
  assert (select count(*) from growth_content_sources s join _r on _r.version_id = s.version_id where s.source_type = 'official_url') > 0, 'official URLs are stored as sources';
end $$;`);
  // freshness: the live fingerprints reproduce the stored ones, so nothing is stale; one changed fact makes exactly its assets stale
  const idx = currentFactIndex(inp);
  const current: Record<string, string> = {};
  for (const d of drafts) for (const f of d.facts) if (f.kind !== "authority_asset" && f.kind !== "demand_object") current[f.ref] = idx.get(f.ref)?.fingerprint ?? "";
  const scan: Record<string, string> = {};
  for (const d of drafts) for (const f of d.facts) if (f.kind === "authority_asset") scan[f.ref] = f.fingerprint;
  const target = Object.keys(current).find((k) => k.endsWith(":deadline"))!;
  const expected = drafts.filter((d) => d.facts.some((f) => f.ref === target)).map((d) => d.slug).sort();
  out.push(`do $$ declare r jsonb; begin
  r := public.authority_stale_assets(${q({ ...current, ...scan })});
  assert jsonb_array_length(r) = 0, 'unchanged live facts: nothing is stale ' || r::text;
  r := public.authority_stale_assets(${q({ ...current, ...scan, [target]: "ffffffffffffffffffffffffffffffff" })});
  assert (select array_agg(x->>'slug' order by x->>'slug') from jsonb_array_elements(r) x) = array[${expected.map((s) => `'${s}'`).join(",")}]::text[], 'exactly the assets that cite the changed fact are stale: ' || r::text;
end $$;`);
  // edition archive index
  const ed = r.edition.draft;
  out.push(`select public.today_record_edition(jsonb_build_object('edition_date', '${BUSY_DAY}', 'asset_id', _r.asset_id, 'version_id', _r.version_id, 'no_news', ${r.edition.noNews}, 'item_count', ${r.items.length})) from _r where slug = '${ed.slug}';`);
  out.push(`do $$ begin assert (select count(*) from today_editions where edition_date = '${BUSY_DAY}') = 1, 'edition indexed'; end $$;`);
  // distribution: every channel payload for the edition passes through enqueue (twice), claim, and honest completion
  const stored: StoredAsset = { slug: ed.slug, versionId: "00000000-0000-0000-0000-000000000000", version: 1, kind: "edition", franchise: ed.franchise, title: ed.headline.text, summary: ed.summary.text, updatedOn: ed.updatedOn, blocks: JSON.parse(JSON.stringify(ed.blocks)) as StoredAsset["blocks"] };
  const dist = toDistributable(stored, "https://providia.app");
  for (const c of ["web", "email", "whatsapp", "telegram", "social"] as const) {
    const { payload, violations } = compileChannel(c, dist);
    if (violations.length) throw new Error(`${c}: ${violations.join("; ")}`);
    for (let i = 0; i < 2; i++) out.push(`select public.distribution_enqueue(jsonb_build_object('content_version_id', _r.version_id, 'channel', '${c}', 'audience_segment', '${c === "email" ? "digest_subscribers" : "all"}', 'schedule_slot', '${BUSY_DAY}', 'scheduled_for', (now() - interval '1 minute')::text, 'payload', ${q(payload)})) from _r where slug = '${ed.slug}';`);
  }
  out.push(`do $$ declare c jsonb; j jsonb; begin
  assert (select count(*) from growth_distribution_jobs where worker_kind = 'authority') = 5, 'replayed enqueues made exactly one job per channel';
  c := public.distribution_claim('rehearsal', 10, 300);
  assert jsonb_array_length(c) = 5, 'all five are claimable';
  for j in select * from jsonb_array_elements(c) loop
    perform public.distribution_complete(jsonb_build_object('job_id', j->>'id', 'worker', 'rehearsal', 'outcome', case when j->>'channel' = 'web' then 'sent' else 'exported' end, 'external_id', case when j->>'channel' = 'web' then '${ed.slug}' else null end));
  end loop;
  assert (select count(*) from growth_distribution_jobs where status = 'exported' and publication_state = 'exported') = 4, 'four channels exported, none claimed as sent';
  assert (select count(*) from growth_distribution_jobs where status = 'sent') = 1, 'only web is sent';
end $$;`);
  out.push("rollback;", "\\o", "\\echo AUTHORITY REHEARSAL SQL OK");
  writeFileSync(process.env.AUTHORITY_EXPORT!, `${out.join("\n")}\n`);
});
