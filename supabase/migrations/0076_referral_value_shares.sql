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
