-- M24 embed partner keys (0079): a public key grants attribution and caps only, never a write. Rolls back everything.
\set ON_ERROR_STOP on
begin;

create function pg_temp.fails(p_sql text, p_pattern text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then return sqlerrm like p_pattern or sqlstate = p_pattern;
end $$;

do $$
declare j jsonb;
begin
  insert into public.widget_partner_keys (key, label, allowed_origins, rate_per_min, daily_cap, created_by)
  values ('pk_abcdefgh1234', 'Example University careers site', '{https://careers.example.edu}', 30, 3, 'admin@providia.test');
  j := public.widget_key_lookup('pk_abcdefgh1234');
  assert j->>'status' = 'active' and j->'allowedOrigins' = '["https://careers.example.edu"]'::jsonb and (j->>'ratePerMin')::int = 30, 'lookup returns limits and allow-list';
  assert public.widget_key_lookup('pk_zzzzzzzzzzzz') is null, 'unknown key -> null (the route treats it as anonymous)';
  assert not exists (select 1 from jsonb_object_keys(j) k where k ~* '(secret|token|password|write)'), 'the lookup carries nothing secret';

  -- key and origin shapes
  assert pg_temp.fails($q$insert into public.widget_partner_keys (key, label, created_by) values ('PK_ABCDEFGH1234', 'Upper', 'a')$q$, '23514'), 'key shape is lowercase pk_ + 12';
  assert pg_temp.fails($q$insert into public.widget_partner_keys (key, label, created_by) values ('pk_short', 'Short', 'a')$q$, '23514'), 'short key refused';
  assert pg_temp.fails($q$insert into public.widget_partner_keys (key, label, allowed_origins, created_by) values ('pk_aaaaaaaaaaaa', 'Http', '{http://insecure.example.edu}', 'a')$q$, '23514'), 'http origin refused';
  assert pg_temp.fails($q$insert into public.widget_partner_keys (key, label, allowed_origins, created_by) values ('pk_aaaaaaaaaaab', 'Wildcard', '{https://*.example.edu}', 'a')$q$, '23514'), 'wildcard origin refused';
  assert pg_temp.fails($q$insert into public.widget_partner_keys (key, label, allowed_origins, created_by) values ('pk_aaaaaaaaaaac', 'Path', '{https://example.edu/careers}', 'a')$q$, '23514'), 'origin with a path refused';
  assert pg_temp.fails($q$insert into public.widget_partner_keys (key, label, allowed_origins, created_by) values ('pk_aaaaaaaaaaae', 'Inject', array['https://x.edu; script-src *'], 'a')$q$, '23514'), 'a CSP directive smuggled into an origin is refused';
  assert pg_temp.fails($q$insert into public.widget_partner_keys (key, label, rate_per_min, created_by) values ('pk_aaaaaaaaaaaf', 'Rate', 100000, 'a')$q$, '23514'), 'rate limit bounded';

  -- daily cap
  assert public.widget_record_load('pk_abcdefgh1234', 'opportunities') and public.widget_record_load('pk_abcdefgh1234', 'funding') and public.widget_record_load('pk_abcdefgh1234', 'opportunities'), 'loads within the cap';
  assert not public.widget_record_load('pk_abcdefgh1234', 'roadmap'), 'the cap is per key per day across widgets';
  assert (select sum(loads) from public.widget_daily_counts where key = 'pk_abcdefgh1234') = 3, 'only three loads counted';
  assert not public.widget_record_load('pk_unknownunkn', 'roadmap'), 'unknown key counts nothing';
  update public.widget_partner_keys set status = 'suspended' where key = 'pk_abcdefgh1234';
  assert public.widget_key_lookup('pk_abcdefgh1234')->>'status' = 'suspended' and not public.widget_record_load('pk_abcdefgh1234', 'roadmap'), 'suspended keys serve nothing';
  assert pg_temp.fails($q$insert into public.widget_daily_counts (key, widget, day, loads) values ('pk_abcdefgh1234', 'admin', current_date, 1)$q$, '23514'), 'only the four widgets are countable';

  -- the counter holds no visitor information
  assert not exists (select 1 from information_schema.columns where table_name = 'widget_daily_counts' and column_name not in ('key', 'widget', 'day', 'loads')), 'counter is key, widget, day, loads only';
end $$;

do $$
begin
  set local role anon;
  assert pg_temp.fails('select * from public.widget_partner_keys', '42501'), 'anon cannot list keys';
  assert pg_temp.fails('select public.widget_record_load(''pk_abcdefgh1234'', ''roadmap'')', '42501'), 'anon cannot write counters';
  assert pg_temp.fails('select public.widget_key_lookup(''pk_abcdefgh1234'')', '42501'), 'anon cannot call the lookup';
  reset role;
  set local role authenticated;
  assert pg_temp.fails('insert into public.widget_partner_keys (key, label, created_by) values (''pk_clientmade12'', ''Mine'', ''me'')', '42501'), 'a client cannot mint keys';
  assert pg_temp.fails('select count(*) from public.widget_daily_counts', '42501'), 'counters not readable by clients';
  reset role;
end $$;

rollback;
