-- M24 embeddable widgets: public partner keys, per-partner caps and anonymous load counters.
--
-- A partner key (pk_<12 lowercase letters/digits>) is PUBLIC. It sits in the embed URL and is used for exactly two things:
--   * attribution (which site shows the widget), and
--   * per-partner limits (requests per minute, loads per day, and an optional list of origins allowed to frame the widget).
-- It grants no read beyond what an anonymous visitor already gets and NO write access of any kind: nothing in this migration or
-- in the embed routes writes opportunity, provider or user data. The only write an embed causes is the anonymous counter below.
--
-- widget_daily_counts is an aggregate: (key, widget, day) -> loads. No visitor id, no IP, no referrer URL. Loads are counted when the
-- page is rendered by the origin server; CDN cache hits are not counted, so this is a floor, not an impression count.
--
-- Rollback: drop function public.widget_key_lookup(text), public.widget_record_load(text, text), public.widget_origins_ok(text[]); drop tables widget_daily_counts, widget_partner_keys.

-- https origins only: scheme://host[:port], lowercase, no path, no wildcard.
create or replace function public.widget_origins_ok(p text[]) returns boolean
language sql immutable parallel safe as $$
  select not exists (select 1 from unnest(p) o where o !~ '^https://([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(:[0-9]{1,5})?$')
$$;

create table public.widget_partner_keys (
  key text primary key check (key ~ '^pk_[a-z0-9]{12}$'),
  label text not null check (length(btrim(label)) between 2 and 120),
  partner_id uuid references public.growth_partners (id) on delete set null,
  -- Optional allow-list of https origins that may frame the widget (frame-ancestors). Empty = any https site.
  allowed_origins text[] not null default '{}' check (cardinality(allowed_origins) <= 10),
  rate_per_min int not null default 60 check (rate_per_min between 1 and 600),
  daily_cap int not null default 50000 check (daily_cap between 1 and 5000000),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_by text not null check (length(btrim(created_by)) > 0),
  created_at timestamptz not null default now(),
  constraint widget_partner_keys_origins_shape check (public.widget_origins_ok(allowed_origins))
);
create index widget_partner_keys_partner on public.widget_partner_keys (partner_id) where partner_id is not null;

create table public.widget_daily_counts (
  key text not null references public.widget_partner_keys (key) on delete cascade,
  widget text not null check (widget in ('opportunities', 'funding', 'readiness', 'roadmap')),
  day date not null,
  loads int not null default 0 check (loads >= 0),
  primary key (key, widget, day)
);

alter table public.widget_partner_keys enable row level security;
alter table public.widget_daily_counts enable row level security;
revoke all on table public.widget_partner_keys, public.widget_daily_counts from public, anon, authenticated;

-- What the embed route needs about a key. Returns null for an unknown key. The key is public; the allow-list and limits are not secret either.
create or replace function public.widget_key_lookup(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('key', key, 'label', label, 'allowedOrigins', to_jsonb(allowed_origins), 'ratePerMin', rate_per_min, 'dailyCap', daily_cap, 'status', status)
  from public.widget_partner_keys where key = p_key
$$;
revoke all on function public.widget_key_lookup(text) from public, anon, authenticated;
grant execute on function public.widget_key_lookup(text) to service_role;

-- Counts one load. Returns false when the key's daily cap is already reached (the route then serves a plain "limit reached" page).
create or replace function public.widget_record_load(p_key text, p_widget text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_cap int; v_used bigint; v_day date := (now() at time zone 'utc')::date;
begin
  select daily_cap into v_cap from public.widget_partner_keys where key = p_key and status = 'active';
  if v_cap is null then return false; end if;
  select coalesce(sum(loads), 0) into v_used from public.widget_daily_counts where key = p_key and day = v_day;
  if v_used >= v_cap then return false; end if;
  insert into public.widget_daily_counts (key, widget, day, loads) values (p_key, p_widget, v_day, 1)
  on conflict (key, widget, day) do update set loads = public.widget_daily_counts.loads + 1;
  return true;
end $$;
revoke all on function public.widget_record_load(text, text) from public, anon, authenticated;
grant execute on function public.widget_record_load(text, text) to service_role;

-- ───────────────────────── admin: issue, list and suspend keys ─────────────────────────
create or replace function public.widget_key_create(p_label text, p_partner uuid, p_origins text[], p_rate int, p_cap int, p_actor text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_key text; v_tries int := 0;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  loop
    v_key := 'pk_' || substr(translate(replace(gen_random_uuid()::text, '-', ''), 'abcdef', 'ghijkl'), 1, 12);
    begin
      insert into public.widget_partner_keys (key, label, partner_id, allowed_origins, rate_per_min, daily_cap, created_by)
      values (v_key, p_label, p_partner, coalesce(p_origins, '{}'), coalesce(p_rate, 60), coalesce(p_cap, 50000), p_actor);
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1; if v_tries > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('key', v_key);
end $$;
revoke all on function public.widget_key_create(text, uuid, text[], int, int, text) from public, anon, authenticated;
grant execute on function public.widget_key_create(text, uuid, text[], int, int, text) to service_role;

create or replace function public.widget_key_set_status(p_key text, p_status text, p_actor text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  update public.widget_partner_keys set status = p_status where key = p_key;
  return found;
end $$;
revoke all on function public.widget_key_set_status(text, text, text) from public, anon, authenticated;
grant execute on function public.widget_key_set_status(text, text, text) to service_role;

create or replace function public.widget_key_admin_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', k.key, 'label', k.label, 'status', k.status, 'allowedOrigins', to_jsonb(k.allowed_origins), 'ratePerMin', k.rate_per_min, 'dailyCap', k.daily_cap,
    'loadsLast30Days', (select coalesce(sum(c.loads), 0) from public.widget_daily_counts c where c.key = k.key and c.day > current_date - 30)) order by k.created_at desc), '[]'::jsonb)
  from public.widget_partner_keys k
$$;
revoke all on function public.widget_key_admin_list() from public, anon, authenticated;
grant execute on function public.widget_key_admin_list() to service_role;
