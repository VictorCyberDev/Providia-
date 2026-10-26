-- Security review (public surfaces) PUB-08: an official_url content source must carry a web address (in ref, or in url, which is https-only);
-- javascript:, data: and friends with no web url are refused by the database (they would be offered as links on the public newsroom pages). Run by scripts/rehearse-migrations.sh. Rolls back.
\set ON_ERROR_STOP on
begin;

create function pg_temp.fails(p_sql text, p_pattern text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then return sqlerrm like p_pattern or sqlstate = p_pattern;
end $$;

do $$
declare ver uuid; r text;
begin
  ver := (public.authority_persist_asset(jsonb_build_object(
    'slug', 'sec-content', 'kind', 'newsroom_item', 'title', 't', 'body', 'b', 'content_hash', repeat('e', 64),
    'blocks', '[{"id":"b","type":"deadline_table"}]'::jsonb, 'claims', '[{"id":"c","text":"t","traces":["fact:sec"]}]'::jsonb,
    'fact_refs', '[{"ref":"fact:sec","kind":"opportunity_fact","fingerprint":"0123456789abcdef"}]'::jsonb,
    'sources', '[{"source_type":"opportunity_cycle","ref":"sec"},{"source_type":"official_url","ref":"https://official.example.org/apply"}]'::jsonb))->>'versionId')::uuid;
  assert exists (select 1 from public.growth_content_sources where growth_content_sources.version_id = ver and growth_content_sources.source_type = 'official_url' and growth_content_sources.ref = 'https://official.example.org/apply'), 'an https official source is stored';
  insert into public.growth_content_sources (version_id, source_type, ref) values (ver, 'official_url', 'http://old-agency.example.gov/apply');
  assert exists (select 1 from public.growth_content_sources where growth_content_sources.ref = 'http://old-agency.example.gov/apply'), 'an http-only official page is still allowed';
  foreach r in array array['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', '//evil.example', 'https://a.example/ b', 'https://a.example/"onmouseover="x', 'https://a.example/<script>', 'ftp://a.example/x', ' https://a.example'] loop
    assert pg_temp.fails(format($q$insert into public.growth_content_sources (version_id, source_type, ref) values (%L, 'official_url', %L)$q$, ver, r), '23514'), 'should be refused: ' || r;
  end loop;
  -- the operator shape (ref is an identifier, url is the https address) is still allowed, and a non-https url is still refused by 0066
  insert into public.growth_content_sources (version_id, source_type, ref, url) values (ver, 'official_url', 'chevening', 'https://www.chevening.org');
  assert pg_temp.fails(format($q$insert into public.growth_content_sources (version_id, source_type, ref, url) values (%L, 'official_url', 'x', 'javascript:alert(1)')$q$, ver), '23514'), 'a javascript: url is refused';
  -- other source types are not constrained by this rule (an opportunity cycle id, an internal page path)
  insert into public.growth_content_sources (version_id, source_type, ref) values (ver, 'internal_page', '/opportunities/x');
end $$;

rollback;
