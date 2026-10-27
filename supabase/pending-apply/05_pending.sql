-- ===== 0076_referral_value_shares =====
begin;
-- M23 value-moment share surfaces: a privacy-safe shareable output with a tracked link.
--
-- A share is a small frozen snapshot a member chose to publish at an unguessable URL (/join/share/<token>). It is NOT a view onto
-- their account. The payload can hold ONLY an allow-listed set of keys, none of which is free text, so it cannot carry a name, an
-- email, a CGPA, a country, a document, an eligibility rule or anything typed by the member. Public titles and dates are looked up
-- from the public catalogue when the page renders. A key that describes the member's own result (verdict, band, status) is stored
-- only when the member explicitly listed it in `fields`; without it the share says only that they looked.
--
-- Claims about the member's own progress are verified by the server before they are stored:
--   learning_milestone   needs a learn_course_completions row (completed) or a learn_enrollments row (started)
--   application_milestone needs the application to exist in the member's synced state (and, when the member chose to share it, with that status)
--   readiness band       is computed by the server from the evidence ledger (src/lib/referral/shares.ts), never taken from the browser
-- A claim the server cannot verify is refused, not softened.
--
-- Rollback: drop function public.referral_share_revoke(uuid,text), public.referral_share_view(text), public.referral_share_create(uuid,text,jsonb,text[],text,text);
--           alter table public.referral_links drop constraint referral_links_share_fk; drop table public.referral_shares; drop function public.referral_payload_keys_ok(jsonb);
--           delete from private.settings where key in ('share_ttl_days','share_daily_cap');

insert into private.settings (key, value) values ('share_ttl_days', '90'::jsonb), ('share_daily_cap', '20'::jsonb) on conflict (key) do nothing;

create or replace function public.referral_payload_keys_ok(p jsonb) returns boolean
language sql immutable parallel safe as $$
  select jsonb_typeof(p) = 'object' and not exists (
    select 1 from jsonb_object_keys(p) k where k <> all (array['opportunities', 'role', 'course', 'verdict', 'band', 'milestone', 'status', 'opportunity'])
  )
$$;

create table public.referral_shares (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (token ~ '^[a-f0-9]{20}$'),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  moment text not null check (moment in ('eligibility_insight', 'readiness_diagnosis', 'learning_milestone', 'opportunity_discovery', 'application_milestone')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 2048),
  fields text[] not null default '{}' check (fields <@ array['verdict', 'band', 'status']),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  view_count int not null default 0 check (view_count >= 0),
  -- no key outside the allow-list, ever (also enforced by the function; this is the backstop)
  constraint referral_shares_payload_keys check (public.referral_payload_keys_ok(payload))
);
create index referral_shares_owner on public.referral_shares (owner_id, created_at desc);

alter table public.referral_links add constraint referral_links_share_fk foreign key (share_id) references public.referral_shares (id) on delete set null;

alter table public.referral_shares enable row level security;
revoke all on table public.referral_shares from public, anon, authenticated;
grant select (id, token, moment, fields, created_at, expires_at, revoked_at, view_count) on public.referral_shares to authenticated;
create policy "own shares" on public.referral_shares for select to authenticated using (auth.uid() = owner_id);

create or replace function public.referral_share_create(p_owner uuid, p_moment text, p_payload jsonb, p_fields text[], p_channel text, p_campaign text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ttl int := coalesce((select (value)::int from private.settings where key = 'share_ttl_days'), 90);
  v_cap int := coalesce((select (value)::int from private.settings where key = 'share_daily_cap'), 20);
  v_allowed text[]; v_private text[] := array['verdict', 'band', 'status'];
  v_fields text[] := coalesce(p_fields, '{}'); k text; v_token text; v_id uuid; v_link uuid; v_code text; v_state jsonb; n int; v_tries int := 0;
  v_channel text := coalesce(nullif(p_channel, ''), 'share'); v_campaign text := coalesce(p_campaign, '');
begin
  if not exists (select 1 from public.profiles where id = p_owner) then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then raise exception 'partners:bad_payload' using errcode = 'P0001'; end if;
  v_allowed := case p_moment
    when 'opportunity_discovery' then array['opportunities']
    when 'eligibility_insight' then array['opportunity', 'verdict']
    when 'readiness_diagnosis' then array['role', 'band']
    when 'learning_milestone' then array['course', 'milestone']
    when 'application_milestone' then array['opportunity', 'status']
    else null end;
  if v_allowed is null then raise exception 'partners:bad_moment' using errcode = 'P0001'; end if;
  for k in select jsonb_object_keys(p_payload) loop
    if k <> all (v_allowed) then raise exception 'partners:forbidden_key' using errcode = 'P0001'; end if;
  end loop;
  -- Private-result keys travel only when the member explicitly chose them; chosen fields must actually be present.
  foreach k in array v_fields loop
    if k <> all (v_private) or not (p_payload ? k) then raise exception 'partners:bad_fields' using errcode = 'P0001'; end if;
  end loop;
  for k in select jsonb_object_keys(p_payload) loop
    if k = any (v_private) and k <> all (v_fields) then raise exception 'partners:private_field_not_chosen' using errcode = 'P0001'; end if;
  end loop;
  -- Shape of values: strings of plain slug characters, or short arrays of them. Nothing free-form.
  for k in select jsonb_object_keys(p_payload) loop
    if k = 'opportunities' then
      if jsonb_typeof(p_payload->k) <> 'array' or jsonb_array_length(p_payload->k) not between 1 and 5
         or exists (select 1 from jsonb_array_elements(p_payload->k) e where jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '^[a-z0-9][a-z0-9-]{0,119}$') then
        raise exception 'partners:bad_payload' using errcode = 'P0001';
      end if;
    elsif jsonb_typeof(p_payload->k) <> 'string' or (p_payload->>k) !~ '^[A-Za-z0-9][A-Za-z0-9 ._-]{0,119}$' then
      raise exception 'partners:bad_payload' using errcode = 'P0001';
    end if;
  end loop;
  if p_payload ? 'verdict' and (p_payload->>'verdict') not in ('likely', 'possible', 'unlikely') then raise exception 'partners:bad_payload' using errcode = 'P0001'; end if;
  if p_payload ? 'band' and (p_payload->>'band') not in ('Ready', 'Building', 'Needs Evidence', 'Missing Skill') then raise exception 'partners:bad_payload' using errcode = 'P0001'; end if;
  if p_payload ? 'milestone' and (p_payload->>'milestone') not in ('started', 'completed') then raise exception 'partners:bad_payload' using errcode = 'P0001'; end if;
  if p_payload ? 'status' and (p_payload->>'status') not in ('in-progress', 'submitted') then raise exception 'partners:bad_payload' using errcode = 'P0001'; end if;

  -- Verification of claims about the member's own progress. Unverifiable means refused.
  if p_moment = 'learning_milestone' then
    if p_payload->>'milestone' = 'completed' then
      if to_regclass('public.learn_course_completions') is null then raise exception 'partners:claim_unverified' using errcode = 'P0001'; end if;
      execute 'select count(*) from public.learn_course_completions where user_id = $1 and slug = $2' into n using p_owner, p_payload->>'course';
    else
      if to_regclass('public.learn_enrollments') is null then raise exception 'partners:claim_unverified' using errcode = 'P0001'; end if;
      execute 'select count(*) from public.learn_enrollments where user_id = $1 and slug = $2' into n using p_owner, p_payload->>'course';
    end if;
    if coalesce(n, 0) < 1 then raise exception 'partners:claim_unverified' using errcode = 'P0001'; end if;
  elsif p_moment = 'application_milestone' then
    select state into v_state from public.user_state where user_id = p_owner;
    if v_state is null or jsonb_typeof(v_state->'applications') <> 'array' or not exists (
      select 1 from jsonb_array_elements(v_state->'applications') x
       where x->>'oppId' = p_payload->>'opportunity'
         and (not (p_payload ? 'status') or x->>'status' = p_payload->>'status' or (p_payload->>'status' = 'in-progress' and x->>'status' in ('submitted', 'decision')))
    ) then raise exception 'partners:claim_unverified' using errcode = 'P0001'; end if;
  end if;

  select count(*) into n from public.referral_shares where owner_id = p_owner and created_at > now() - interval '24 hours';
  if n >= v_cap then raise exception 'partners:share_cap' using errcode = 'P0001'; end if;

  loop
    v_token := substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);
    begin
      insert into public.referral_shares (token, owner_id, moment, payload, fields, expires_at)
      values (v_token, p_owner, p_moment, p_payload, v_fields, now() + make_interval(days => v_ttl)) returning id into v_id;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1; if v_tries > 5 then raise; end if;
    end;
  end loop;
  -- The link belongs to this share, so its attribution is exact: this share, this moment, this channel.
  v_tries := 0;
  loop
    v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    begin
      insert into public.referral_links (code, owner_id, moment, channel, campaign, share_id) values (v_code, p_owner, p_moment, v_channel, v_campaign, v_id) returning id into v_link;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1; if v_tries > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('shareId', v_id, 'token', v_token, 'linkCode', v_code, 'expiresInDays', v_ttl);
end $$;
revoke all on function public.referral_share_create(uuid, text, jsonb, text[], text, text) from public, anon, authenticated;
grant execute on function public.referral_share_create(uuid, text, jsonb, text[], text, text) to service_role;

-- What the public share page may read. Returns the frozen snapshot and the link code, never the owner id or any account field.
create or replace function public.referral_share_view(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.referral_shares%rowtype; v_code text;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{20}$' then return null; end if;
  select * into s from public.referral_shares where token = p_token and revoked_at is null and expires_at > now();
  if not found then return null; end if;
  update public.referral_shares set view_count = view_count + 1 where id = s.id;
  select code into v_code from public.referral_links where share_id = s.id and revoked_at is null limit 1;
  return jsonb_build_object('moment', s.moment, 'payload', s.payload, 'fields', to_jsonb(s.fields), 'linkCode', v_code, 'createdAt', s.created_at);
end $$;
revoke all on function public.referral_share_view(text) from public, anon, authenticated;
grant execute on function public.referral_share_view(text) to service_role;

create or replace function public.referral_share_revoke(p_owner uuid, p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  update public.referral_shares set revoked_at = now() where token = p_token and owner_id = p_owner and revoked_at is null returning id into v_id;
  if v_id is null then return false; end if;
  update public.referral_links set revoked_at = now() where share_id = v_id and revoked_at is null;
  return true;
end $$;
revoke all on function public.referral_share_revoke(uuid, text) from public, anon, authenticated;
grant execute on function public.referral_share_revoke(uuid, text) to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000030', '0076_referral_value_shares') on conflict do nothing;
commit;

-- ===== 0077_campus_ambassadors =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000031', '0077_campus_ambassadors') on conflict do nothing;
commit;

-- ===== 0078_partner_outreach_controls =====
begin;
-- M24 institutional distribution: partner targeting and outreach controls. EXTENDS growth_partners / growth_outreach (0067);
-- it does not create a second partner or outreach table.
--
-- The rules live in the database so no caller, including the growth operator and any automation, can route around them:
--   1. VERIFIED targets only. A partner is a provider from the source network (opportunity_providers). Outreach may be addressed only to
--      a recorded provider_contacts row whose purpose is 'partnership' and whose address or form sits under a VERIFIED provider domain
--      (provider_domains.verification_state = 'verified', an editorial decision). Never a guessed address, never a bought list.
--   2. Human approval before any send. Moving an outreach out of 'planned' (to 'sent') needs approval_state = 'approved' for the EXACT
--      content (approved_hash = content_hash). Editing the text after approval silently withdraws the approval. The approval columns can
--      be written only by the human-approval function; the growth operator role is refused if it tries.
--   3. One open outreach per partner and topic (partial unique index), plus a cool-down: no new outreach to a partner within
--      partner_outreach_cooldown_days of the last one sent, whatever the topic.
--   4. Suppression list: a provider, a domain or a single contact can be suppressed; nothing may be drafted, approved or sent to them.
--      A partner that declines is suppressed automatically.
--   5. The system may only ever move 'planned' -> 'sent'. Dry runs and exports change nothing.
--
-- Rollback: drop trigger growth_outreach_gate / growth_outreach_after on growth_outreach; drop functions partners_* below (partners_provider_blockers, partners_outreach_blockers, partners_eligible_targets, ...); drop table
--   partner_suppressions; alter table growth_outreach drop the added columns; alter table growth_partners drop column provider_id;
--   delete from private.settings where key = 'partner_outreach_cooldown_days'.

insert into private.settings (key, value) values ('partner_outreach_cooldown_days', '45'::jsonb) on conflict (key) do nothing;

alter table public.growth_partners
  add column if not exists provider_id text references public.opportunity_providers (id) on update cascade on delete restrict;
create unique index if not exists growth_partners_one_per_provider on public.growth_partners (provider_id) where provider_id is not null;

alter table public.growth_outreach
  add column if not exists topic text,
  add column if not exists utility text check (utility is null or utility in ('opportunity_feed', 'funding_intelligence', 'readiness_resources', 'roadmap')),
  add column if not exists contact_id bigint references public.provider_contacts (id) on delete restrict,
  add column if not exists subject text check (subject is null or length(subject) between 1 and 200),
  add column if not exists body text check (body is null or length(body) between 1 and 6000),
  add column if not exists content_hash text,
  add column if not exists approval_state text not null default 'draft' check (approval_state in ('draft', 'approved', 'rejected')),
  add column if not exists approved_by text,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_hash text,
  add column if not exists dispatch text check (dispatch is null or dispatch in ('export', 'email', 'manual')),
  add column if not exists exported_at timestamptz,
  add column if not exists provider_message_id text;
update public.growth_outreach set topic = 'legacy-' || id::text where topic is null;
alter table public.growth_outreach alter column topic set not null, alter column topic set default 'general';
alter table public.growth_outreach add constraint growth_outreach_topic_shape check (topic ~ '^[a-z0-9][a-z0-9_-]{0,79}$');
alter table public.growth_outreach add constraint growth_outreach_approved_complete check (
  approval_state <> 'approved' or (nullif(btrim(approved_by), '') is not null and approved_at is not null and approved_hash is not null)
);
create index if not exists growth_outreach_contact on public.growth_outreach (contact_id) where contact_id is not null;
create unique index if not exists growth_outreach_one_open on public.growth_outreach (partner_id, topic) where status in ('planned', 'sent');

create table public.partner_suppressions (
  id bigint generated always as identity primary key,
  scope text not null check (scope in ('provider', 'domain', 'contact')),
  value text not null check (value = lower(value) and length(value) between 1 and 254),
  reason text not null check (length(btrim(reason)) > 0 and length(reason) <= 300),
  added_by text not null check (length(btrim(added_by)) > 0),
  added_at timestamptz not null default now(),
  unique (scope, value)
);
alter table public.partner_suppressions enable row level security;
revoke all on table public.partner_suppressions from public, anon, authenticated;

-- ───────────────────────── blockers (definer: reads provider tables and settings the operator role cannot) ─────────────────────────
-- Returns 'ok' or the first blocker code. Pure read. Keyed by provider so it also answers for providers that are not partners yet.
create or replace function public.partners_provider_blockers(p_provider text, p_contact bigint, p_channel text, p_partner uuid, p_except uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c public.provider_contacts%rowtype; v_host text; v_cool int;
begin
  if p_provider is null then return 'no_provider'; end if;
  if not exists (select 1 from public.provider_domains where provider_id = p_provider and verification_state = 'verified') then return 'provider_unverified'; end if;
  if p_contact is null then return 'no_contact'; end if;
  select * into c from public.provider_contacts where id = p_contact;
  if not found or c.provider_id <> p_provider then return 'contact_not_provider'; end if;
  if c.purpose <> 'partnership' then return 'contact_wrong_purpose'; end if;
  if (p_channel = 'email' and c.kind <> 'email') or (p_channel = 'form' and c.kind <> 'form_url') or (p_channel = 'call' and c.kind <> 'phone') then return 'contact_channel_mismatch'; end if;
  if c.kind = 'email' then v_host := lower(split_part(c.value, '@', 2));
  elsif c.kind = 'form_url' then v_host := lower(substring(c.value from '^https://([^/:?#]+)'));
  end if;
  if c.kind in ('email', 'form_url') and not exists (
    select 1 from public.provider_domains d where d.provider_id = p_provider and d.verification_state = 'verified' and (v_host = d.domain or v_host like '%.' || d.domain)
  ) then return 'contact_domain_unverified'; end if;
  if exists (select 1 from public.partner_suppressions s where (s.scope = 'provider' and s.value = lower(p_provider))
        or (s.scope = 'contact' and s.value = lower(c.value))
        or (s.scope = 'domain' and v_host is not null and (v_host = s.value or v_host like '%.' || s.value))) then return 'partner_suppressed'; end if;
  v_cool := coalesce((select (value)::int from private.settings where key = 'partner_outreach_cooldown_days'), 45);
  if p_partner is not null and exists (select 1 from public.growth_outreach o where o.partner_id = p_partner and (p_except is null or o.id <> p_except) and o.sent_at is not null and o.sent_at > now() - make_interval(days => v_cool)) then return 'cooldown_active'; end if;
  return 'ok';
end $$;
revoke all on function public.partners_provider_blockers(text, bigint, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.partners_provider_blockers(text, bigint, text, uuid, uuid) to service_role;

create or replace function public.partners_outreach_blockers(p_partner uuid, p_contact bigint, p_channel text, p_except uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select public.partners_provider_blockers((select provider_id from public.growth_partners where id = p_partner), p_contact, p_channel, p_partner, p_except)
$$;
revoke all on function public.partners_outreach_blockers(uuid, bigint, text, uuid) from public, anon, authenticated;
grant execute on function public.partners_outreach_blockers(uuid, bigint, text, uuid) to service_role, growth_owner;

-- ───────────────────────── the gate ─────────────────────────
-- Invoker trigger (so current_user tells us whether the growth operator role is the one writing).
create or replace function public.growth_outreach_gate() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare v_block text; v_leaving boolean; v_approving boolean;
begin
  if current_user = 'growth_owner' then
    if (tg_op = 'INSERT' and (new.approval_state <> 'draft' or new.approved_by is not null or new.approved_at is not null or new.approved_hash is not null or new.dispatch is not null or new.exported_at is not null or new.provider_message_id is not null))
       or (tg_op = 'UPDATE' and (new.approval_state is distinct from old.approval_state or new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at
            or new.approved_hash is distinct from old.approved_hash or new.dispatch is distinct from old.dispatch or new.exported_at is distinct from old.exported_at
            or new.provider_message_id is distinct from old.provider_message_id)) then
      raise exception 'growth:approval_is_human_only' using errcode = 'P0001';
    end if;
  end if;

  new.content_hash := case when new.body is null then null else encode(sha256(convert_to(coalesce(new.subject, '') || E'\n' || new.body, 'UTF8')), 'hex') end;
  -- Editing the text after approval withdraws the approval: what was approved is exactly what is sent, or nothing.
  if new.approval_state = 'approved' and new.approved_hash is distinct from new.content_hash and new.status = 'planned' then
    new.approval_state := 'draft'; new.approved_by := null; new.approved_at := null; new.approved_hash := null;
  end if;

  if new.sent_at is not null and new.status = 'planned' then raise exception 'growth:sent_without_status' using errcode = 'P0001'; end if;

  if tg_op = 'INSERT' and new.status = 'planned' and exists (select 1 from public.growth_outreach o where o.partner_id = new.partner_id and o.topic = new.topic and o.status in ('planned', 'sent')) then
    raise exception 'growth:outreach_already_open' using errcode = 'P0001';
  end if;

  v_leaving := (tg_op = 'INSERT' and new.status <> 'planned') or (tg_op = 'UPDATE' and old.status = 'planned' and new.status <> 'planned');
  v_approving := new.approval_state = 'approved' and (tg_op = 'INSERT' or old.approval_state <> 'approved');

  if v_leaving and new.approval_state = 'rejected' and new.status = 'no_response' and new.sent_at is null then
    -- an internal rejection closes the draft; nothing is sent, so there is nothing to gate
    new.updated_at := now();
    return new;
  end if;
  if v_leaving then
    if new.status <> 'sent' then raise exception 'growth:bad_transition' using errcode = 'P0001'; end if;
    if new.approval_state <> 'approved' or new.approved_hash is null or new.approved_hash is distinct from new.content_hash then raise exception 'growth:outreach_not_approved' using errcode = 'P0001'; end if;
  end if;
  if v_leaving or v_approving or (tg_op = 'INSERT' and new.status = 'planned' and new.contact_id is not null) then
    v_block := public.partners_outreach_blockers(new.partner_id, new.contact_id, new.channel, case when tg_op = 'UPDATE' then new.id else null end);
    if v_block <> 'ok' then raise exception 'growth:%', v_block using errcode = 'P0001'; end if;
  end if;
  if v_approving and (new.subject is null or new.body is null or new.utility is null) then raise exception 'growth:outreach_incomplete' using errcode = 'P0001'; end if;
  if v_leaving then new.sent_at := coalesce(new.sent_at, now()); end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.growth_outreach_gate() from public, anon, authenticated;
grant execute on function public.growth_outreach_gate() to growth_owner, service_role;
create trigger growth_outreach_gate before insert or update on public.growth_outreach for each row execute function public.growth_outreach_gate();

-- A partner that declines is suppressed automatically (definer: the operator role cannot write the suppression list itself).
create or replace function public.growth_outreach_after() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_provider text;
begin
  if new.status = 'declined' and (tg_op = 'INSERT' or old.status <> 'declined') then
    select provider_id into v_provider from public.growth_partners where id = new.partner_id;
    if v_provider is not null then
      insert into public.partner_suppressions (scope, value, reason, added_by) values ('provider', lower(v_provider), 'partner declined', 'system') on conflict do nothing;
    end if;
    update public.growth_partners set status = 'declined', updated_at = now() where id = new.partner_id and status <> 'declined';
  end if;
  return null;
end $$;
revoke all on function public.growth_outreach_after() from public, anon, authenticated;
create trigger growth_outreach_after after insert or update on public.growth_outreach for each row execute function public.growth_outreach_after();

-- ───────────────────────── human-facing functions (service_role only; the server checks the admin first) ─────────────────────────
create or replace function public.partners_ensure_partner(p_provider text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.opportunity_providers%rowtype; v_id uuid;
begin
  select * into p from public.opportunity_providers where id = p_provider;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  select id into v_id from public.growth_partners where provider_id = p.id;
  if v_id is not null then return v_id; end if;
  insert into public.growth_partners (slug, name, kind, provider_id, public_url)
  values (left(p.slug, 80), left(p.name, 200), 'other', p.id, case when p.website_url ~ '^https://' then p.website_url else null end)
  on conflict (slug) do update set provider_id = coalesce(public.growth_partners.provider_id, excluded.provider_id) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.partners_ensure_partner(text) from public, anon, authenticated;
grant execute on function public.partners_ensure_partner(text) to service_role;

-- Providers that may be approached today: verified domain, a partnership contact under it, not suppressed, not in cool-down, nothing open.
create or replace function public.partners_eligible_targets(p_limit int default 50) returns table (provider_id text, provider_slug text, provider_name text, contact_id bigint, contact_kind text, partner_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select pr.id, pr.slug, pr.name, c.id, c.kind, gp.id
  from public.opportunity_providers pr
  join public.provider_contacts c on c.provider_id = pr.id and c.purpose = 'partnership'
  left join public.growth_partners gp on gp.provider_id = pr.id
  where public.partners_provider_blockers(pr.id, c.id, case c.kind when 'email' then 'email' when 'form_url' then 'form' else 'call' end, gp.id, null) = 'ok'
    and not exists (select 1 from public.growth_outreach o join public.growth_partners p2 on p2.id = o.partner_id where p2.provider_id = pr.id and o.status in ('planned', 'sent'))
  order by pr.name limit least(greatest(p_limit, 1), 200)
$$;
revoke all on function public.partners_eligible_targets(int) from public, anon, authenticated;
grant execute on function public.partners_eligible_targets(int) to service_role;

create or replace function public.partners_draft_outreach(p_partner uuid, p_contact bigint, p_channel text, p_topic text, p_utility text, p_subject text, p_body text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_key text := 'ptr-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  insert into public.growth_outreach (partner_id, outreach_key, channel, status, topic, utility, contact_id, subject, body, summary)
  values (p_partner, v_key, p_channel, 'planned', p_topic, p_utility, p_contact, p_subject, p_body, left('drafted by ' || p_actor, 2000)) returning id into v_id;
  return jsonb_build_object('outreachId', v_id, 'contentHash', (select content_hash from public.growth_outreach where id = v_id));
end $$;
revoke all on function public.partners_draft_outreach(uuid, bigint, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.partners_draft_outreach(uuid, bigint, text, text, text, text, text, text) to service_role;

-- A human approves the EXACT content they were shown (p_hash). If the text changed meanwhile, nothing is approved.
create or replace function public.partners_approve_outreach(p_outreach uuid, p_actor text, p_hash text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.growth_outreach%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into o from public.growth_outreach where id = p_outreach for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if o.status <> 'planned' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  if o.content_hash is null or p_hash is distinct from o.content_hash then raise exception 'partners:content_changed' using errcode = 'P0001'; end if;
  update public.growth_outreach set approval_state = 'approved', approved_by = p_actor, approved_at = now(), approved_hash = o.content_hash where id = p_outreach;
  return jsonb_build_object('outreachId', p_outreach, 'approvedHash', o.content_hash);
end $$;
revoke all on function public.partners_approve_outreach(uuid, text, text) from public, anon, authenticated;
grant execute on function public.partners_approve_outreach(uuid, text, text) to service_role;

create or replace function public.partners_reject_outreach(p_outreach uuid, p_actor text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  update public.growth_outreach set approval_state = 'rejected', approved_by = null, approved_at = null, approved_hash = null, status = case when status = 'planned' then 'no_response' else status end
   where id = p_outreach and status = 'planned';
end $$;
revoke all on function public.partners_reject_outreach(uuid, text) from public, anon, authenticated;
grant execute on function public.partners_reject_outreach(uuid, text) to service_role;

-- Records that an APPROVED message went out ('email' = sent by the system, 'manual' = a person confirms they sent it, 'export' = bundle produced, nothing sent).
create or replace function public.partners_mark_dispatched(p_outreach uuid, p_mode text, p_message_id text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.growth_outreach%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  if p_mode not in ('export', 'email', 'manual') then raise exception 'partners:bad_mode' using errcode = 'P0001'; end if;
  select * into o from public.growth_outreach where id = p_outreach for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if p_mode = 'export' then
    if o.approval_state <> 'approved' then raise exception 'growth:outreach_not_approved' using errcode = 'P0001'; end if;
    update public.growth_outreach set dispatch = 'export', exported_at = now() where id = p_outreach;
    return jsonb_build_object('outreachId', p_outreach, 'status', o.status, 'sent', false);
  end if;
  update public.growth_outreach set status = 'sent', dispatch = p_mode, provider_message_id = left(p_message_id, 200), sent_at = now() where id = p_outreach;
  return jsonb_build_object('outreachId', p_outreach, 'status', 'sent', 'sent', true);
end $$;
revoke all on function public.partners_mark_dispatched(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.partners_mark_dispatched(uuid, text, text, text) to service_role;

create or replace function public.partners_add_suppression(p_scope text, p_value text, p_reason text, p_actor text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.partner_suppressions (scope, value, reason, added_by) values (p_scope, lower(btrim(p_value)), p_reason, p_actor) on conflict (scope, value) do nothing;
end $$;
revoke all on function public.partners_add_suppression(text, text, text, text) from public, anon, authenticated;
grant execute on function public.partners_add_suppression(text, text, text, text) to service_role;

-- The review queue: outreach with its partner, target and approval state. Admin-only (the server checks first).
create or replace function public.partners_outreach_queue(p_limit int default 100) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'partner', gp.name, 'providerId', gp.provider_id, 'topic', o.topic, 'utility', o.utility, 'channel', o.channel, 'status', o.status,
    'approvalState', o.approval_state, 'approvedBy', o.approved_by, 'contentHash', o.content_hash, 'subject', o.subject, 'body', o.body,
    'contact', (select c.value from public.provider_contacts c where c.id = o.contact_id), 'dispatch', o.dispatch, 'sentAt', o.sent_at, 'createdAt', o.created_at
  ) order by o.created_at desc), '[]'::jsonb)
  from (select * from public.growth_outreach order by created_at desc limit least(greatest(p_limit, 1), 500)) o join public.growth_partners gp on gp.id = o.partner_id
$$;
revoke all on function public.partners_outreach_queue(int) from public, anon, authenticated;
grant execute on function public.partners_outreach_queue(int) to service_role;

-- Pre-flight for a send: answers {ok:true, to, channel, subject, body} only when the message is approved for its exact text AND every blocker is clear
-- (verified target, not suppressed, outside the cool-down, nothing else open). The recipient is revealed only on ok, so a caller cannot read an address
-- for a message that may not go. Pure read; the database trigger repeats every check when the send is recorded.
create or replace function public.partners_send_preflight(p_outreach uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare o public.growth_outreach%rowtype; v_block text; v_to text;
begin
  select * into o from public.growth_outreach where id = p_outreach;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if o.status <> 'planned' then return jsonb_build_object('ok', false, 'reason', 'not_planned'); end if;
  if o.subject is null or o.body is null then return jsonb_build_object('ok', false, 'reason', 'incomplete'); end if;
  if o.approval_state <> 'approved' or o.approved_hash is null then return jsonb_build_object('ok', false, 'reason', 'not_approved'); end if;
  if o.approved_hash is distinct from o.content_hash then return jsonb_build_object('ok', false, 'reason', 'content_changed'); end if;
  v_block := public.partners_outreach_blockers(o.partner_id, o.contact_id, o.channel, o.id);
  if v_block <> 'ok' then return jsonb_build_object('ok', false, 'reason', v_block); end if;
  select value into v_to from public.provider_contacts where id = o.contact_id;
  return jsonb_build_object('ok', true, 'to', v_to, 'channel', o.channel, 'subject', o.subject, 'body', o.body, 'contentHash', o.content_hash);
end $$;
revoke all on function public.partners_send_preflight(uuid) from public, anon, authenticated;
grant execute on function public.partners_send_preflight(uuid) to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000032', '0078_partner_outreach_controls') on conflict do nothing;
commit;

-- ===== 0079_embed_partner_keys =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000033', '0079_embed_partner_keys') on conflict do nothing;
commit;

