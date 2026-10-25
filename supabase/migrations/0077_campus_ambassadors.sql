-- M23 campus ambassadors: applied -> approved -> active -> paused, campaigns, versioned approved resources, tracked links,
-- and an aggregate-only dashboard with k-anonymity. Lightweight on purpose: five tables, one transition function, one dashboard function.
--
-- Rules
--   * Applying creates a row in status 'applied'. Only an admin (through the server, which checks ADMIN_EMAILS) approves or rejects.
--   * The graph is enforced by a trigger, so no code path can skip a step:
--       applied -> approved | rejected;  approved -> active | paused;  active -> paused;  paused -> active | rejected.  rejected is final.
--   * Only an ACTIVE ambassador can create ambassador-tagged links, and only for a LIVE campaign.
--   * Resources are versioned. An approved version is immutable; ambassadors can read only approved, non-retired versions of live resources.
--   * An ambassador sees only their own aggregate outcomes. Every count that is derived from users is suppressed below
--     k = referral_k_min (5) distinct people, and the browser/API never receives an individual: no id, no name, no email, no date per person.
--
-- Rollback: drop function public.ambassador_dashboard(uuid), public.ambassador_link_create(uuid,text,text), public.ambassador_transition(uuid,text,text,text),
--   public.ambassador_apply(uuid,text,text,text); alter table referral_links/referral_attributions/referral_funnel_events drop their ambassador FKs;
--   drop tables ambassador_resource_versions, ambassador_resources, ambassador_campaigns, ambassador_status_log, ambassadors;
--   delete from private.settings where key = 'referral_k_min'.

insert into private.settings (key, value) values ('referral_k_min', '5'::jsonb) on conflict (key) do nothing;

create table public.ambassadors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  status text not null default 'applied' check (status in ('applied', 'approved', 'active', 'paused', 'rejected')),
  institution text not null check (length(btrim(institution)) between 2 and 160),
  country text not null default '' check (country = '' or country ~ '^[A-Za-z]{2}$'),
  motivation text not null default '' check (length(motivation) <= 800),
  applied_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  activated_at timestamptz,
  paused_at timestamptz,
  note text check (note is null or length(note) <= 500),
  updated_at timestamptz not null default now()
);

create table public.ambassador_status_log (
  id bigint generated always as identity primary key,
  ambassador_id uuid not null references public.ambassadors (id) on delete cascade,
  from_status text,
  to_status text not null,
  actor text not null check (length(btrim(actor)) > 0),
  note text check (note is null or length(note) <= 500),
  at timestamptz not null default now()
);
create index ambassador_status_log_ambassador on public.ambassador_status_log (ambassador_id);

create table public.ambassador_campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  name text not null check (length(btrim(name)) between 2 and 120),
  description text not null default '' check (length(description) <= 600),
  status text not null default 'draft' check (status in ('draft', 'live', 'ended')),
  starts_on date,
  ends_on date,
  created_by text not null check (length(btrim(created_by)) > 0),
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create table public.ambassador_resources (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  kind text not null check (kind in ('message', 'image', 'template', 'guide')),
  title text not null check (length(btrim(title)) between 2 and 120),
  created_at timestamptz not null default now()
);

create table public.ambassador_resource_versions (
  resource_id uuid not null references public.ambassador_resources (id) on delete cascade,
  version int not null check (version >= 1),
  body text not null check (length(btrim(body)) between 1 and 4000),
  asset_url text check (asset_url is null or asset_url ~ '^https://'),
  status text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (resource_id, version),
  constraint ambassador_resource_versions_approved check (status = 'draft' or (nullif(btrim(approved_by), '') is not null and approved_at is not null))
);

-- An approved version never changes (only retiring is allowed). A new text is a new version.
create or replace function public.ambassador_resource_version_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status in ('approved', 'retired') then
    if new.body is distinct from old.body or new.asset_url is distinct from old.asset_url or new.version <> old.version or new.resource_id <> old.resource_id
       or new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at then
      raise exception 'partners:approved_version_immutable' using errcode = 'P0001';
    end if;
    if old.status = 'retired' and new.status <> 'retired' then raise exception 'partners:approved_version_immutable' using errcode = 'P0001'; end if;
    if new.status = 'draft' then raise exception 'partners:approved_version_immutable' using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;
revoke all on function public.ambassador_resource_version_guard() from public, anon, authenticated;
create trigger ambassador_resource_version_guard before update on public.ambassador_resource_versions for each row execute function public.ambassador_resource_version_guard();

-- Status graph and audit log, enforced by the database itself.
create or replace function public.ambassador_status_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'applied' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
    return new;
  end if;
  if new.status = old.status then return new; end if;
  if not ((old.status = 'applied' and new.status in ('approved', 'rejected'))
       or (old.status = 'approved' and new.status in ('active', 'paused'))
       or (old.status = 'active' and new.status = 'paused')
       or (old.status = 'paused' and new.status in ('active', 'rejected'))) then
    raise exception 'partners:bad_transition' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  if new.status = 'active' and new.activated_at is null then new.activated_at := now(); end if;
  if new.status = 'paused' then new.paused_at := now(); end if;
  return new;
end $$;
revoke all on function public.ambassador_status_guard() from public, anon, authenticated;
create trigger ambassador_status_guard before insert or update on public.ambassadors for each row execute function public.ambassador_status_guard();

alter table public.referral_links add constraint referral_links_ambassador_fk foreign key (ambassador_id) references public.ambassadors (id) on delete set null;
alter table public.referral_attributions add constraint referral_attributions_ambassador_fk foreign key (ambassador_id) references public.ambassadors (id) on delete set null;
alter table public.referral_funnel_events add constraint referral_funnel_events_ambassador_fk foreign key (ambassador_id) references public.ambassadors (id) on delete set null;

do $$
declare t text;
begin
  for t in select unnest(array['ambassadors', 'ambassador_status_log', 'ambassador_campaigns', 'ambassador_resources', 'ambassador_resource_versions']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;
-- An ambassador can read their own application row (status, institution) and nothing about anyone else.
grant select (id, user_id, status, institution, country, applied_at, activated_at, paused_at) on public.ambassadors to authenticated;
create policy "own ambassador row" on public.ambassadors for select to authenticated using (auth.uid() = user_id);

create or replace function public.ambassador_apply(p_user uuid, p_institution text, p_country text, p_motivation text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_status text;
begin
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  select id, status into v_id, v_status from public.ambassadors where user_id = p_user;
  if v_id is not null then return jsonb_build_object('ambassadorId', v_id, 'status', v_status, 'created', false); end if;
  insert into public.ambassadors (user_id, institution, country, motivation) values (p_user, btrim(p_institution), coalesce(p_country, ''), coalesce(p_motivation, '')) returning id into v_id;
  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note) values (v_id, null, 'applied', 'applicant', null);
  return jsonb_build_object('ambassadorId', v_id, 'status', 'applied', 'created', true);
end $$;
revoke all on function public.ambassador_apply(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_apply(uuid, text, text, text) to service_role;

-- The only way to change status. The actor is required and logged. Approve/reject/pause need an admin actor (the server checks ADMIN_EMAILS);
-- the ambassador may activate themselves once approved, and may pause themselves (actor 'self').
create or replace function public.ambassador_transition(p_id uuid, p_to text, p_actor text, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.ambassadors%rowtype; v_from text;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into a from public.ambassadors where id = p_id for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  v_from := a.status;
  update public.ambassadors set status = p_to, decided_by = case when p_to in ('approved', 'rejected') then p_actor else decided_by end,
    decided_at = case when p_to in ('approved', 'rejected') then now() else decided_at end, note = coalesce(left(p_note, 500), note) where id = p_id;
  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note) values (p_id, v_from, p_to, p_actor, left(p_note, 500));
  return jsonb_build_object('ambassadorId', p_id, 'from', v_from, 'status', p_to);
end $$;
revoke all on function public.ambassador_transition(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_transition(uuid, text, text, text) to service_role;

-- Ambassador-tagged link: active ambassador, live campaign, channel slug.
create or replace function public.ambassador_link_create(p_user uuid, p_campaign text, p_channel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.ambassadors%rowtype; v_channel text := coalesce(nullif(p_channel, ''), 'campus');
  v_id uuid; v_code text; v_tries int := 0;
  v_cap int := coalesce((select (value)::int from private.settings where key = 'referral_link_cap'), 60);
begin
  select * into a from public.ambassadors where user_id = p_user;
  if not found or a.status <> 'active' then raise exception 'partners:not_active_ambassador' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.ambassador_campaigns where slug = p_campaign and status = 'live') then raise exception 'partners:campaign_not_live' using errcode = 'P0001'; end if;
  select id, code into v_id, v_code from public.referral_links
    where owner_id = p_user and ambassador_id = a.id and moment = 'general' and channel = v_channel and campaign = p_campaign and share_id is null and revoked_at is null;
  if v_id is not null then return jsonb_build_object('linkId', v_id, 'code', v_code, 'created', false); end if;
  if (select count(*) from public.referral_links where owner_id = p_user and revoked_at is null) >= v_cap then raise exception 'partners:link_cap' using errcode = 'P0001'; end if;
  loop
    v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    begin
      insert into public.referral_links (code, owner_id, moment, channel, campaign, ambassador_id) values (v_code, p_user, 'general', v_channel, p_campaign, a.id) returning id into v_id;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1; if v_tries > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('linkId', v_id, 'code', v_code, 'created', true);
end $$;
revoke all on function public.ambassador_link_create(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_link_create(uuid, text, text) to service_role;

-- {count, suppressed} cell used by the dashboard.
create or replace function public.k_cell(p_count int, p_k int) returns jsonb
language sql immutable parallel safe as $$
  select case when p_count is not null and p_count >= p_k then jsonb_build_object('count', p_count, 'suppressed', false) else jsonb_build_object('count', null, 'suppressed', true) end
$$;
revoke all on function public.k_cell(int, int) from public, anon, authenticated;
grant execute on function public.k_cell(int, int) to service_role;

-- Aggregate-only dashboard for ONE ambassador (resolved by the server from the session, never from a request field).
-- Cells are objects {count, suppressed}. A user-derived count below k is returned as {count: null, suppressed: true}. Visits are an anonymous
-- counter, not people, so they are shown as is. The caller (src/domain/partners/ambassador.ts) additionally applies complementary suppression
-- so a hidden cell cannot be recovered by subtracting the visible ones from the total.
create or replace function public.ambassador_dashboard(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a public.ambassadors%rowtype;
  k int := coalesce((select (value)::int from private.settings where key = 'referral_k_min'), 5);
  v_visits bigint; v_total jsonb; v_rows jsonb;
  cell jsonb;
begin
  select * into a from public.ambassadors where user_id = p_user;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  select coalesce(sum(v.visits), 0) into v_visits from public.referral_link_visits v join public.referral_links l on l.id = v.link_id where l.ambassador_id = a.id;

  select jsonb_build_object(
    'signups', public.k_cell(count(*)::int, k),
    'activated', public.k_cell((count(*) filter (where status = 'activated'))::int, k)
  ) into v_total from public.referral_attributions where ambassador_id = a.id and status in ('pending', 'activated');

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.channel, x.campaign), '[]'::jsonb) into v_rows from (
    select at.channel, at.campaign,
           public.k_cell(count(*)::int, k) as signups,
           public.k_cell((count(*) filter (where at.status = 'activated'))::int, k) as activated,
           public.k_cell((select count(distinct e.referred_id)::int from public.referral_funnel_events e where e.ambassador_id = a.id and e.channel = at.channel and e.campaign = at.campaign and e.kind = 'outcome'), k) as outcomes
    from public.referral_attributions at where at.ambassador_id = a.id and at.status in ('pending', 'activated') group by at.channel, at.campaign
  ) x;

  select public.k_cell(count(distinct referred_id)::int, k) into cell from public.referral_funnel_events where ambassador_id = a.id and kind = 'outcome';
  return jsonb_build_object('status', a.status, 'k', k, 'visits', v_visits, 'totals', v_total || jsonb_build_object('outcomes', cell), 'breakdown', v_rows);
end $$;
revoke all on function public.ambassador_dashboard(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_dashboard(uuid) to service_role;

-- ───────────────────────── what the ambassador page and the admin pages read ─────────────────────────
-- The ambassador's own overview: their status, the live campaigns, the APPROVED resources (latest approved version of each) and their own links.
create or replace function public.ambassador_overview(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.ambassadors%rowtype;
begin
  select * into a from public.ambassadors where user_id = p_user;
  if not found then return jsonb_build_object('applied', false); end if;
  return jsonb_build_object(
    'applied', true, 'ambassadorId', a.id, 'status', a.status, 'institution', a.institution, 'appliedAt', a.applied_at,
    'campaigns', case when a.status = 'active' then coalesce((select jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'description', c.description, 'startsOn', c.starts_on, 'endsOn', c.ends_on) order by c.created_at) from public.ambassador_campaigns c where c.status = 'live'), '[]'::jsonb) else '[]'::jsonb end,
    'resources', case when a.status = 'active' then coalesce((
      select jsonb_agg(jsonb_build_object('slug', r.slug, 'kind', r.kind, 'title', r.title, 'version', v.version, 'body', v.body, 'assetUrl', v.asset_url) order by r.created_at)
      from public.ambassador_resources r
      join lateral (select * from public.ambassador_resource_versions x where x.resource_id = r.id and x.status = 'approved' order by x.version desc limit 1) v on true
    ), '[]'::jsonb) else '[]'::jsonb end,
    'links', coalesce((select jsonb_agg(jsonb_build_object('code', l.code, 'channel', l.channel, 'campaign', l.campaign) order by l.created_at) from public.referral_links l where l.ambassador_id = a.id and l.revoked_at is null), '[]'::jsonb)
  );
end $$;
revoke all on function public.ambassador_overview(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_overview(uuid) to service_role;

create or replace function public.ambassador_admin_list(p_status text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'status', a.status, 'institution', a.institution, 'country', a.country, 'motivation', a.motivation, 'appliedAt', a.applied_at, 'decidedBy', a.decided_by, 'note', a.note) order by a.applied_at desc), '[]'::jsonb)
  from public.ambassadors a where p_status is null or a.status = p_status
$$;
revoke all on function public.ambassador_admin_list(text) from public, anon, authenticated;
grant execute on function public.ambassador_admin_list(text) to service_role;

create or replace function public.ambassador_campaign_upsert(p_slug text, p_name text, p_description text, p_status text, p_starts date, p_ends date, p_actor text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  insert into public.ambassador_campaigns (slug, name, description, status, starts_on, ends_on, created_by)
  values (p_slug, p_name, coalesce(p_description, ''), coalesce(p_status, 'draft'), p_starts, p_ends, p_actor)
  on conflict (slug) do update set name = excluded.name, description = excluded.description, status = excluded.status, starts_on = excluded.starts_on, ends_on = excluded.ends_on
  returning id into v_id;
  return jsonb_build_object('campaignId', v_id);
end $$;
revoke all on function public.ambassador_campaign_upsert(text, text, text, text, date, date, text) from public, anon, authenticated;
grant execute on function public.ambassador_campaign_upsert(text, text, text, text, date, date, text) to service_role;

-- New text is always a NEW draft version of the resource (approved versions never change).
create or replace function public.ambassador_resource_save(p_slug text, p_kind text, p_title text, p_body text, p_asset_url text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ver int;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  insert into public.ambassador_resources (slug, kind, title) values (p_slug, p_kind, p_title)
  on conflict (slug) do update set title = excluded.title returning id into v_id;
  select coalesce(max(version), 0) + 1 into v_ver from public.ambassador_resource_versions where resource_id = v_id;
  insert into public.ambassador_resource_versions (resource_id, version, body, asset_url) values (v_id, v_ver, p_body, nullif(p_asset_url, ''));
  return jsonb_build_object('resourceId', v_id, 'version', v_ver);
end $$;
revoke all on function public.ambassador_resource_save(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_resource_save(text, text, text, text, text, text) to service_role;

create or replace function public.ambassador_resource_decide(p_slug text, p_version int, p_decision text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select id into v_id from public.ambassador_resources where slug = p_slug;
  if v_id is null then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if p_decision = 'approve' then
    update public.ambassador_resource_versions set status = 'approved', approved_by = p_actor, approved_at = now() where resource_id = v_id and version = p_version and status = 'draft';
    if not found then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  elsif p_decision = 'retire' then
    update public.ambassador_resource_versions set status = 'retired' where resource_id = v_id and version = p_version and status in ('draft', 'approved');
    if not found then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  else
    raise exception 'partners:bad_decision' using errcode = 'P0001';
  end if;
  return jsonb_build_object('resourceId', v_id, 'version', p_version, 'decision', p_decision);
end $$;
revoke all on function public.ambassador_resource_decide(text, int, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_resource_decide(text, int, text, text) to service_role;
