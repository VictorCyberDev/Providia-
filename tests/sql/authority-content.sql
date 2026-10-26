-- Authority (0070) and Today (0071): persistence invariants, staleness, RLS. Rolls back everything it creates.
\set ON_ERROR_STOP on
begin;

do $$
declare
  r jsonb; r2 jsonb; msg text; asset uuid; v1 uuid; v2 uuid; n int;
  good jsonb := jsonb_build_object(
    'slug', 'closing-soon-2026-10-25', 'kind', 'newsroom_item', 'title', 'Closing soon', 'summary', 's', 'body', 'b', 'entity_key', 'edition:2026-10-25', 'topic_key', 'closing_soon',
    'franchise', 'closing_soon', 'edition_date', '2026-10-25', 'content_hash', repeat('a', 64),
    'blocks', '[{"id":"b1","type":"deadline_table"}]'::jsonb,
    'claims', '[{"id":"c1","text":"X closes on 9 November 2026","traces":["fact:x:deadline"]}]'::jsonb,
    'fact_refs', '[{"ref":"fact:x:deadline","kind":"opportunity_fact","fingerprint":"0123456789abcdef","checked_at":"2026-10-20"}]'::jsonb,
    'sources', '[{"source_type":"opportunity_cycle","ref":"x"},{"source_type":"official_url","ref":"https://example.org/x","url":"https://example.org/x"}]'::jsonb,
    'links', '[{"path":"/s/x","anchor":"X","rel":"source"}]'::jsonb);
begin
  -- ── the database refuses what the compiler's validators also refuse ──
  begin perform public.authority_persist_asset(good - 'fact_refs'); assert false, 'no fact refs accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'authority:no_fact_refs', msg; end;
  begin perform public.authority_persist_asset(jsonb_set(good, '{blocks}', '[]'::jsonb)); assert false, 'no blocks accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'authority:no_blocks', msg; end;
  begin perform public.authority_persist_asset(jsonb_set(good, '{claims}', '[{"id":"c1","text":"unsourced","traces":[]}]'::jsonb)); assert false, 'untraced claim accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'authority:untraced_claim', msg; end;
  begin perform public.authority_persist_asset(jsonb_set(good, '{claims}', '[{"id":"c1","text":"t","traces":["fact:other"]}]'::jsonb)); assert false, 'trace to undeclared ref accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'authority:trace_to_unknown_ref', msg; end;
  begin perform public.authority_persist_asset(jsonb_set(good, '{sources}', '[{"source_type":"growth_signal","ref":"sig"}]'::jsonb)); assert false, 'ungrounded accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'authority:unsourced_content', msg; end;
  begin perform public.authority_persist_asset(jsonb_set(good, '{kind}', '"other"')); assert false, 'bad kind accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'authority:bad_kind', msg; end;
  assert not exists (select 1 from growth_content_assets where slug = 'closing-soon-2026-10-25'), 'a refused call left an asset behind';

  -- ── create, noop on identical content, update on changed content ──
  r := public.authority_persist_asset(good);
  assert r->>'action' = 'created' and (r->>'version')::int = 1, r::text;
  asset := (r->>'assetId')::uuid; v1 := (r->>'versionId')::uuid;
  assert (select status from growth_content_versions where id = v1) = 'published', 'compiled version is published';
  assert (select count(*) from authority_fact_refs where version_id = v1) = 1, 'fact refs stored';
  assert (select count(*) from growth_content_sources where version_id = v1) = 2, 'sources stored';
  assert (select count(*) from growth_internal_links where from_asset_id = asset) = 1, 'link stored';
  r2 := public.authority_persist_asset(good);
  assert r2->>'action' = 'noop' and (r2->>'versionId')::uuid = v1, 'identical content is a no-op: ' || r2::text;
  r2 := public.authority_persist_asset(jsonb_set(good, '{content_hash}', to_jsonb(repeat('b', 64))));
  assert r2->>'action' = 'updated' and (r2->>'version')::int = 2, r2::text;
  v2 := (r2->>'versionId')::uuid;
  assert (select status from growth_content_versions where id = v1) = 'retired' and (select status from growth_content_versions where id = v2) = 'published', 'the newest version is the only published one';
  assert (select count(*) from growth_content_assets where slug = 'closing-soon-2026-10-25') = 1, 'one canonical asset';

  -- ── canonical uniqueness per (entity, topic) ──
  begin
    insert into growth_content_assets (slug, kind, title, entity_key, topic_key) values ('dup-asset', 'newsroom_item', 't', 'edition:2026-10-25', 'closing_soon');
    assert false, 'second active canonical asset for the same entity+topic accepted';
  exception when unique_violation then null; end;

  -- ── freshness: fingerprints at compile time vs now ──
  r := public.authority_stale_assets('{"fact:x:deadline":"0123456789abcdef"}');
  assert jsonb_array_length(r) = 0, 'unchanged facts: not stale ' || r::text;
  r := public.authority_stale_assets('{"fact:x:deadline":"ffffffffffffffff"}');
  assert jsonb_array_length(r) = 1 and r->0->>'slug' = 'closing-soon-2026-10-25' and r->0->'changedRefs' = '["fact:x:deadline"]'::jsonb, 'changed fact: stale ' || r::text;
  r := public.authority_stale_assets('{}');
  assert jsonb_array_length(r) = 1 and r->0->'missingRefs' = '["fact:x:deadline"]'::jsonb, 'a fact that is gone makes the asset stale ' || r::text;

  -- ── editions: idempotent per (date, format); refuses an unapproved version ──
  r := public.today_record_edition(jsonb_build_object('edition_date', '2026-10-25', 'asset_id', asset, 'version_id', v2, 'no_news', false, 'item_count', 1));
  r2 := public.today_record_edition(jsonb_build_object('edition_date', '2026-10-25', 'asset_id', asset, 'version_id', v2, 'no_news', false, 'item_count', 1));
  assert r->>'editionId' = r2->>'editionId', 're-recording the same day keeps one edition';
  begin perform public.today_record_edition(jsonb_build_object('edition_date', '2026-10-26', 'asset_id', asset, 'version_id', v1, 'no_news', true, 'item_count', 0)); assert false, 'retired version recorded';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'today:version_not_approved', msg; end;
  begin insert into today_editions (edition_date, asset_id, version_id, no_news, item_count) values ('2026-10-27', asset, v2, true, 3); assert false, 'no_news with items accepted';
  exception when check_violation then null; end;
end $$;

-- ── RLS and grants: no client role can read or write any of these tables or call any of these functions ──
do $$
declare t text; f record; anon_ok boolean; msg text;
begin
  for t in select unnest(array['authority_fact_refs', 'authority_compile_runs', 'today_editions', 'distribution_deliveries']) loop
    assert (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass), t || ' has RLS disabled';
    assert not has_table_privilege('anon', 'public.' || t, 'select') and not has_table_privilege('authenticated', 'public.' || t, 'select'), t || ' readable by a client role';
    assert not has_table_privilege('anon', 'public.' || t, 'insert') and not has_table_privilege('authenticated', 'public.' || t, 'insert'), t || ' writable by a client role';
    assert has_table_privilege('service_role', 'public.' || t, 'select'), t || ' not readable by service_role';
  end loop;
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'authority\_%' or p.proname like 'today\_%' or p.proname like 'distribution\_%') loop
    assert not has_function_privilege('anon', f.oid, 'execute') and not has_function_privilege('authenticated', f.oid, 'execute'), f.proname || ' callable by a client role';
    assert has_function_privilege('service_role', f.oid, 'execute'), f.proname || ' not callable by service_role';
    assert exists (select 1 from pg_proc where oid = f.oid and (prosecdef = false or array_to_string(proconfig, ',') like '%search_path=public, pg_temp%')), f.proname || ' search_path not pinned';
  end loop;
  -- growth_owner (the M18 safety role) gained no access to anything outside growth_*
  assert not has_table_privilege('growth_owner', 'public.today_editions', 'select'), 'growth_owner can read today_editions';
  assert not has_table_privilege('growth_owner', 'public.distribution_deliveries', 'select'), 'growth_owner can read distribution_deliveries';
  -- as anon, even a direct read is refused by the database
  set local role anon;
  begin perform 1 from public.today_editions; assert false, 'anon read today_editions';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.growth_content_versions; assert false, 'anon read growth_content_versions';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

rollback;
