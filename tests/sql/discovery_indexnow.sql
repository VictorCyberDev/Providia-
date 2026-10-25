-- Functional test for the IndexNow submission ledger (0085): server-only, valid rows only, upsert by url.
\set ON_ERROR_STOP on
begin;
do $$
begin
  insert into public.discovery_indexnow_submissions (url, content_hash) values ('https://providia.app/opportunities/x', repeat('a', 32));
  insert into public.discovery_indexnow_submissions (url, content_hash) values ('https://providia.app/opportunities/x', repeat('b', 32))
    on conflict (url) do update set content_hash = excluded.content_hash, submitted_at = now();
  assert (select count(*) from public.discovery_indexnow_submissions) = 1, 'one row per url';
  assert (select content_hash from public.discovery_indexnow_submissions) = repeat('b', 32), 'upsert replaced the hash';
  begin insert into public.discovery_indexnow_submissions (url, content_hash) values ('javascript:alert(1)', repeat('a', 32)); assert false, 'non-http url accepted';
  exception when check_violation then null; end;
  begin insert into public.discovery_indexnow_submissions (url, content_hash) values ('https://providia.app/y', 'nothex'); assert false, 'bad hash accepted';
  exception when check_violation then null; end;
end $$;

set local role anon;
do $$
begin
  begin perform 1 from public.discovery_indexnow_submissions; assert false, 'anon can read';
  exception when insufficient_privilege then null; end;
  begin insert into public.discovery_indexnow_submissions (url, content_hash) values ('https://providia.app/z', repeat('a', 32)); assert false, 'anon can write';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
begin
  begin perform 1 from public.discovery_indexnow_submissions; assert false, 'authenticated can read';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
