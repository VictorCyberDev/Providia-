-- M23 referral flywheel: attribution that survives invite -> signup -> activation -> outcome, first-party only.
--
-- Extends (never duplicates) the existing model: profiles.referral_code, public.referrals (0001), claim_referral (0002), the
-- additive referrals.source_channel / campaign columns (0067) and the aggregate growth_referral_events (0067).
--
-- What is new
--   referral_links           tracked links a member creates around a value moment (channel, campaign, optional ambassador).
--   referral_link_visits     ANONYMOUS per-link per-day counter. No visitor id, no IP, no user agent, no cookie id.
--   referral_attributions    one row per referred account: who invited, which link, which moment/channel/campaign, status.
--   referral_funnel_events   append-only ledger of the deterministic funnel events (signup, email_confirmed, behaviour,
--                            activated, outcome, held, released, rejected). One row per (referred, kind, detail).
--   referral_rewards         one row per referrer rewarded (idempotent, never before activation).
--   referral_attach / referral_evaluate / referral_record_network / referral_review / referral_link_create /
--   referral_link_visit      server-only functions (service_role). Clients cannot call them.
--
-- Definitions (mirrored in src/domain/partners/activation.ts, asserted equal by tests)
--   behaviours:  profile_completed, saved_opportunity, learning_started, application_started
--   activation:  email confirmed AND >= 2 distinct behaviours AND account at least referral_min_activation_age_hours old
--   outcomes:    application_submitted, course_completed. Recorded ONLY for users whose own settings have the
--                "anonImprove" consent switched on (user_state.state.consents.anonImprove.on = true).
--   reward:      granted only inside the activation path, when the referrer's ACTIVATED count reaches the private goal.
--                Confirming an email alone never rewards (this migration replaces confirm_referral to stop doing that).
--
-- Anti-abuse: self-referral impossible (check + resolver), velocity limit per referrer per 24 hours, one account per
-- (referrer, network) beyond referral_max_per_network is held, an account from the referrer's own trial network is held.
-- The network code is the keyed one-way code the trial flow already uses (src/lib/trial.ts), compared with
-- private.trial_claims. Held accounts are not counted and not rewarded until an admin releases them.
--
-- Privacy: nothing here stores an address, a fingerprint or a third-party id. Deleting an account cascades to its rows.
--
-- Rollback (in order): drop function public.referral_link_visit(text), public.referral_link_create(uuid,text,text,text),
--   public.referral_review(uuid,text,text), public.referral_record_network(uuid,text), public.referral_evaluate(uuid),
--   public.referral_reward_check(uuid), public.referral_attach(uuid,text), public.referral_emit(uuid,text,text),
--   public.referral_resolve(text); drop tables referral_rewards, referral_funnel_events, referral_attributions,
--   referral_link_visits, referral_links; delete the settings rows below; then restore confirm_referral (0001),
--   claim_referral (0002), handle_new_user (0001) and my_referral_progress (0001) from those files.

insert into private.settings (key, value) values
  ('referral_min_activation_age_hours', '24'::jsonb),
  ('referral_max_per_network', '2'::jsonb),
  ('referral_velocity_24h', '30'::jsonb),
  ('referral_link_cap', '60'::jsonb)
on conflict (key) do nothing;

create table public.referral_links (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]{10}$'),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  moment text not null default 'general' check (moment in ('general', 'eligibility_insight', 'readiness_diagnosis', 'learning_milestone', 'opportunity_discovery', 'application_milestone')),
  channel text not null default 'direct' check (channel ~ '^[a-z0-9_]{1,40}$'),
  campaign text not null default '' check (campaign ~ '^[a-z0-9_-]{0,60}$'),
  ambassador_id uuid, -- foreign key added in 0077 once ambassadors exists
  share_id uuid,      -- foreign key added in 0076 once referral_shares exists
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index referral_links_owner on public.referral_links (owner_id);
create index referral_links_ambassador on public.referral_links (ambassador_id) where ambassador_id is not null;
create index referral_links_share on public.referral_links (share_id) where share_id is not null;
create unique index referral_links_tuple on public.referral_links (owner_id, moment, channel, campaign, coalesce(ambassador_id::text, ''), coalesce(share_id::text, '')) where revoked_at is null;

create table public.referral_link_visits (
  link_id uuid not null references public.referral_links (id) on delete cascade,
  day date not null,
  visits int not null default 0 check (visits >= 0),
  primary key (link_id, day)
);

create table public.referral_attributions (
  referred_id uuid primary key references public.profiles (id) on delete cascade,
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  link_id uuid references public.referral_links (id) on delete set null,
  moment text not null default 'general',
  channel text not null default 'direct' check (channel ~ '^[a-z0-9_]{1,40}$'),
  campaign text not null default '' check (campaign ~ '^[a-z0-9_-]{0,60}$'),
  ambassador_id uuid, -- foreign key added in 0077
  status text not null default 'pending' check (status in ('pending', 'held', 'activated', 'rejected')),
  reason text check (reason is null or reason ~ '^[a-z0-9_]{1,60}$'),
  network_hash text check (network_hash is null or length(network_hash) >= 32),
  signed_up_at timestamptz not null default now(),
  confirmed_at timestamptz,
  activated_at timestamptz,
  decided_by text,
  constraint referral_attributions_no_self check (referred_id <> referrer_id),
  constraint referral_attributions_activated_ts check (status <> 'activated' or activated_at is not null)
);
create index referral_attributions_referrer on public.referral_attributions (referrer_id, status);
create index referral_attributions_link on public.referral_attributions (link_id) where link_id is not null;
create index referral_attributions_ambassador on public.referral_attributions (ambassador_id) where ambassador_id is not null;
create index referral_attributions_network on public.referral_attributions (referrer_id, network_hash) where network_hash is not null;

create table public.referral_funnel_events (
  id bigint generated always as identity primary key,
  referred_id uuid not null references public.profiles (id) on delete cascade,
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  link_id uuid references public.referral_links (id) on delete set null,
  ambassador_id uuid,
  moment text not null default 'general',
  channel text not null default 'direct',
  campaign text not null default '',
  kind text not null check (kind in ('signup', 'email_confirmed', 'behaviour', 'activated', 'outcome', 'held', 'released', 'rejected')),
  detail text not null default '' check (detail ~ '^[a-z0-9_:.-]{0,80}$'),
  occurred_at timestamptz not null default now(),
  unique (referred_id, kind, detail),
  -- the deterministic vocabulary: nothing else can be written
  constraint referral_funnel_events_vocab check (
    (kind = 'behaviour' and detail in ('profile_completed', 'saved_opportunity', 'learning_started', 'application_started'))
    or (kind = 'outcome' and detail in ('application_submitted', 'course_completed'))
    or (kind in ('held', 'released', 'rejected') and detail <> '')
    or (kind in ('signup', 'email_confirmed', 'activated') and detail = '')
  )
);
create index referral_funnel_events_referrer on public.referral_funnel_events (referrer_id, kind);
create index referral_funnel_events_link on public.referral_funnel_events (link_id) where link_id is not null;
create index referral_funnel_events_ambassador on public.referral_funnel_events (ambassador_id, kind) where ambassador_id is not null;

create table public.referral_rewards (
  referrer_id uuid primary key references public.profiles (id) on delete cascade,
  activated_count int not null check (activated_count >= 1),
  basis text not null default 'activated_goal' check (basis in ('activated_goal', 'legacy_confirmed')),
  granted_at timestamptz not null default now()
);

do $$
declare t text;
begin
  for t in select unnest(array['referral_links', 'referral_link_visits', 'referral_attributions', 'referral_funnel_events', 'referral_rewards']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;
-- A member may read their own link rows (so the invite page can list them). Nothing else is readable by a client, and no client can write.
grant select on public.referral_links to authenticated;
create policy "own referral links" on public.referral_links for select to authenticated using (auth.uid() = owner_id);

-- Legacy rewards: referrers already at the goal under the old confirm-only rule keep what they were given and cannot be paid twice.
insert into public.referral_rewards (referrer_id, activated_count, basis)
select referrer_id, count(*)::int, 'legacy_confirmed' from public.referrals where status = 'confirmed'
group by referrer_id having count(*) >= coalesce((select (value)::int from private.settings where key = 'referral_goal'), 200)
on conflict do nothing;

-- Existing referrals become attributions (status pending, channel from the 0067 columns). They activate through the same rules as new ones.
insert into public.referral_attributions (referred_id, referrer_id, channel, campaign, signed_up_at, confirmed_at)
select r.referred_id, r.referrer_id, coalesce(r.source_channel, 'direct'), coalesce(r.campaign, ''), r.created_at, r.confirmed_at
from public.referrals r where r.status <> 'rejected'
on conflict do nothing;

-- ───────────────────────── resolver and ledger helpers ─────────────────────────
-- A code is either a tracked link code (10 chars) or a member's own profile code (8 hex chars). Never yourself, never revoked.
create or replace function public.referral_resolve(p_code text) returns table (referrer uuid, link uuid)
language sql stable security definer set search_path = public as $$
  select referrer, link from (
    select l.owner_id as referrer, l.id as link, 0 as pri from public.referral_links l where l.code = lower(btrim(p_code)) and l.revoked_at is null
    union all
    select p.id, null::uuid, 1 from public.profiles p where p.referral_code = lower(btrim(p_code))
  ) c order by pri limit 1
$$;
revoke all on function public.referral_resolve(text) from public, anon, authenticated;
grant execute on function public.referral_resolve(text) to service_role;

create or replace function public.referral_emit(p_referred uuid, p_kind text, p_detail text default '') returns boolean
language plpgsql security definer set search_path = public as $$
declare a public.referral_attributions%rowtype; n int;
begin
  select * into a from public.referral_attributions where referred_id = p_referred;
  if not found then return false; end if;
  insert into public.referral_funnel_events (referred_id, referrer_id, link_id, ambassador_id, moment, channel, campaign, kind, detail)
  values (a.referred_id, a.referrer_id, a.link_id, a.ambassador_id, a.moment, a.channel, a.campaign, p_kind, coalesce(p_detail, ''))
  on conflict (referred_id, kind, detail) do nothing;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.referral_emit(uuid, text, text) from public, anon, authenticated;
grant execute on function public.referral_emit(uuid, text, text) to service_role;

-- ───────────────────────── capture at sign-up ─────────────────────────
-- Internal. Creates the referrals row (the existing sign-up truth) and the attribution, applies the velocity limit.
create or replace function public.referral_attach(p_referred uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ref uuid; v_link uuid; l public.referral_links%rowtype;
  v_recent int; v_max int := coalesce((select (value)::int from private.settings where key = 'referral_velocity_24h'), 30);
  v_status text := 'pending'; v_reason text;
begin
  if p_referred is null or p_code is null then return; end if;
  select r.referrer, r.link into v_ref, v_link from public.referral_resolve(p_code) r;
  if v_ref is null or v_ref = p_referred then return; end if;
  insert into public.referrals (referrer_id, referred_id) values (v_ref, p_referred) on conflict do nothing;
  if not found then return; end if; -- this account already has an inviter: the first one wins
  update public.profiles set referred_by = v_ref where id = p_referred and referred_by is null;
  if v_link is not null then select * into l from public.referral_links where id = v_link; end if;
  select count(*) into v_recent from public.referral_attributions where referrer_id = v_ref and signed_up_at > now() - interval '24 hours';
  if v_recent >= v_max then v_status := 'held'; v_reason := 'velocity'; end if;
  insert into public.referral_attributions (referred_id, referrer_id, link_id, moment, channel, campaign, ambassador_id, status, reason)
  values (p_referred, v_ref, v_link, coalesce(l.moment, 'general'), coalesce(l.channel, 'direct'), coalesce(l.campaign, ''), l.ambassador_id, v_status, v_reason);
  update public.referrals set source_channel = coalesce(l.channel, 'direct'), campaign = nullif(coalesce(l.campaign, ''), '') where referred_id = p_referred;
  perform public.referral_emit(p_referred, 'signup');
  if v_status = 'held' then perform public.referral_emit(p_referred, 'held', v_reason); end if;
end $$;
revoke all on function public.referral_attach(uuid, text) from public, anon, authenticated;
grant execute on function public.referral_attach(uuid, text) to service_role;

-- New accounts: unchanged behaviour (profile, then inviter), except the inviter code may now be a tracked link code.
-- The attribution is best effort: it can never make sign-up fail, and it is all-or-nothing (a failure rolls back its own rows).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  if new.raw_user_meta_data ? 'ref' then
    begin
      perform public.referral_attach(new.id, new.raw_user_meta_data->>'ref');
    exception when others then
      raise warning 'referral_attach failed: %', sqlerrm;
    end;
  end if;
  if new.email_confirmed_at is not null then perform confirm_referral(new.id); end if;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Google sign-ups claim once, within an hour of creating the account, never yourself, only if no inviter is set yet.
create or replace function public.claim_referral(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_created timestamptz;
  v_confirmed timestamptz;
begin
  if v_me is null or p_code is null then return; end if;
  select created_at, email_confirmed_at into v_created, v_confirmed from auth.users where id = v_me;
  if v_created is null or v_created < now() - interval '1 hour' then return; end if;
  if exists (select 1 from profiles where id = v_me and referred_by is not null) then return; end if;
  if exists (select 1 from referrals where referred_id = v_me) then return; end if;
  begin
    perform public.referral_attach(v_me, p_code);
  exception when others then
    raise warning 'referral_attach failed: %', sqlerrm;
  end;
  if v_confirmed is not null then perform confirm_referral(v_me); end if;
end $$;
revoke all on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- ───────────────────────── confirm, activate, reward ─────────────────────────
-- Confirming an email records that fact. It no longer rewards anyone: rewards come only from activation.
create or replace function public.confirm_referral(p_referred uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_referrer uuid;
begin
  update referrals set status = 'confirmed', confirmed_at = now()
    where referred_id = p_referred and status = 'pending'
    returning referrer_id into v_referrer;
  if v_referrer is null then return; end if;
  update public.referral_attributions set confirmed_at = coalesce(confirmed_at, now()) where referred_id = p_referred;
  perform public.referral_emit(p_referred, 'email_confirmed');
end $$;
revoke all on function public.confirm_referral(uuid) from public, anon, authenticated;

create or replace function public.referral_reward_check(p_referrer uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_goal int := (select (value)::int from private.settings where key = 'referral_goal');
  v_months int := (select (value)::int from private.settings where key = 'referral_reward_months');
  n int; got int;
begin
  select count(*) into n from public.referral_attributions where referrer_id = p_referrer and status = 'activated';
  if v_goal is null or n < v_goal then return false; end if;
  insert into public.referral_rewards (referrer_id, activated_count) values (p_referrer, n) on conflict do nothing;
  get diagnostics got = row_count;
  if got = 0 then return false; end if; -- already rewarded (also covers legacy rewards)
  update public.profiles set plan = 'plus', plus_source = 'referral',
    plus_until = greatest(coalesce(plus_until, now()), now()) + make_interval(months => v_months)
    where id = p_referrer;
  return true;
end $$;
revoke all on function public.referral_reward_check(uuid) from public, anon, authenticated;
grant execute on function public.referral_reward_check(uuid) to service_role;

-- The deterministic evaluation of ONE referred account. Idempotent: running it twice changes nothing the second time.
create or replace function public.referral_evaluate(p_referred uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.referral_attributions%rowtype;
  v_min_hours int := coalesce((select (value)::int from private.settings where key = 'referral_min_activation_age_hours'), 24);
  v_confirmed boolean; st jsonb; p public.profiles%rowtype;
  v_behaviours text[] := '{}'; v_activated boolean := false; v_rewarded boolean := false; v_outcomes text[] := '{}';
  v_consent boolean; n int;
begin
  select * into a from public.referral_attributions where referred_id = p_referred for update;
  if not found then return jsonb_build_object('status', 'unattributed'); end if;
  if a.status = 'rejected' then return jsonb_build_object('status', 'rejected'); end if;
  select (email_confirmed_at is not null) into v_confirmed from auth.users where id = p_referred;
  if not coalesce(v_confirmed, false) then return jsonb_build_object('status', a.status, 'confirmed', false, 'behaviours', '[]'::jsonb); end if;
  if a.confirmed_at is null then
    update public.referral_attributions set confirmed_at = now() where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'email_confirmed');
  end if;

  select * into p from public.profiles where id = p_referred;
  select state into st from public.user_state where user_id = p_referred;
  st := coalesce(st, '{}'::jsonb);
  if coalesce(p.country, '') <> '' and p.level is not null then v_behaviours := array_append(v_behaviours, 'profile_completed'); end if;
  if jsonb_typeof(st->'saved') = 'array' and jsonb_array_length(st->'saved') >= 1 then v_behaviours := array_append(v_behaviours, 'saved_opportunity'); end if;
  if jsonb_typeof(st->'applications') = 'array' and exists (select 1 from jsonb_array_elements(st->'applications') x where x->>'status' in ('in-progress', 'submitted', 'decision')) then
    v_behaviours := array_append(v_behaviours, 'application_started');
  end if;
  if to_regclass('public.learn_enrollments') is not null then
    execute 'select count(*) from public.learn_enrollments where user_id = $1' into n using p_referred;
    if n >= 1 then v_behaviours := array_append(v_behaviours, 'learning_started'); end if;
  end if;
  perform public.referral_emit(p_referred, 'behaviour', b) from unnest(v_behaviours) b;

  if a.status = 'pending' and cardinality(v_behaviours) >= 2 and a.signed_up_at <= now() - make_interval(hours => v_min_hours) then
    update public.referral_attributions set status = 'activated', activated_at = now() where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'activated');
    v_activated := true;
    v_rewarded := public.referral_reward_check(a.referrer_id);
  end if;

  -- Outcomes: only for activated accounts, only with the member's own consent to anonymous improvement, only counted in aggregate.
  if a.status = 'activated' or v_activated then
    v_consent := coalesce((st->'consents'->'anonImprove'->>'on')::boolean, false);
    if v_consent then
      if jsonb_typeof(st->'applications') = 'array' and exists (select 1 from jsonb_array_elements(st->'applications') x where x->>'status' in ('submitted', 'decision')) then
        if public.referral_emit(p_referred, 'outcome', 'application_submitted') then v_outcomes := array_append(v_outcomes, 'application_submitted'); end if;
      end if;
      if to_regclass('public.learn_course_completions') is not null then
        execute 'select count(*) from public.learn_course_completions where user_id = $1' into n using p_referred;
        if n >= 1 and public.referral_emit(p_referred, 'outcome', 'course_completed') then v_outcomes := array_append(v_outcomes, 'course_completed'); end if;
      end if;
    end if;
  end if;
  return jsonb_build_object('status', (select status from public.referral_attributions where referred_id = p_referred), 'confirmed', true,
    'behaviours', to_jsonb(v_behaviours), 'activatedNow', v_activated, 'rewardedNow', v_rewarded, 'outcomesRecorded', to_jsonb(v_outcomes));
end $$;
revoke all on function public.referral_evaluate(uuid) from public, anon, authenticated;
grant execute on function public.referral_evaluate(uuid) to service_role;

-- Referred accounts whose evaluation may have changed (cheap candidate list for the scheduled job).
create or replace function public.referral_evaluation_candidates(p_limit int default 500) returns setof uuid
language sql stable security definer set search_path = public as $$
  select referred_id from public.referral_attributions where status in ('pending', 'activated') order by signed_up_at desc limit least(greatest(p_limit, 1), 2000)
$$;
revoke all on function public.referral_evaluation_candidates(int) from public, anon, authenticated;
grant execute on function public.referral_evaluation_candidates(int) to service_role;

-- ───────────────────────── anti-abuse: network ─────────────────────────
-- Called by the server with the keyed one-way network code (same construction as the trial: HMAC of the IPv4 / IPv6 /64).
create or replace function public.referral_record_network(p_referred uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.referral_attributions%rowtype;
  v_cap int := coalesce((select (value)::int from private.settings where key = 'referral_max_per_network'), 2);
  v_reason text; n int;
begin
  if p_hash is null or length(p_hash) < 32 then return jsonb_build_object('recorded', false, 'reason', 'no_network'); end if;
  select * into a from public.referral_attributions where referred_id = p_referred for update;
  if not found then return jsonb_build_object('recorded', false, 'reason', 'unattributed'); end if;
  if a.network_hash is not null then return jsonb_build_object('recorded', false, 'reason', 'already_recorded'); end if;
  -- Only near sign-up: later requests say nothing about where the account was made.
  if a.signed_up_at < now() - interval '24 hours' then return jsonb_build_object('recorded', false, 'reason', 'too_late'); end if;
  update public.referral_attributions set network_hash = p_hash where referred_id = p_referred;
  if a.status = 'pending' then
    if exists (select 1 from private.trial_claims tc where tc.user_id = a.referrer_id and tc.ip_hash = p_hash) then
      v_reason := 'same_network_as_referrer';
    else
      select count(*) into n from public.referral_attributions x
        where x.referrer_id = a.referrer_id and x.network_hash = p_hash and x.referred_id <> a.referred_id and x.status in ('pending', 'activated');
      if n >= v_cap then v_reason := 'network_cap'; end if;
    end if;
    if v_reason is not null then
      update public.referral_attributions set status = 'held', reason = v_reason where referred_id = p_referred;
      perform public.referral_emit(p_referred, 'held', v_reason);
    end if;
  end if;
  return jsonb_build_object('recorded', true, 'held', v_reason is not null, 'reason', v_reason);
end $$;
revoke all on function public.referral_record_network(uuid, text) from public, anon, authenticated;
grant execute on function public.referral_record_network(uuid, text) to service_role;

-- Human review of a held (or pending) account. Release returns it to pending (it still has to activate); reject is final.
create or replace function public.referral_review(p_referred uuid, p_decision text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.referral_attributions%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into a from public.referral_attributions where referred_id = p_referred for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if p_decision = 'release' then
    if a.status <> 'held' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
    update public.referral_attributions set status = 'pending', reason = null, decided_by = p_actor where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'released', 'reviewed');
  elsif p_decision = 'reject' then
    if a.status not in ('held', 'pending') then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
    update public.referral_attributions set status = 'rejected', reason = coalesce(a.reason, 'rejected_on_review'), decided_by = p_actor where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'rejected', 'reviewed');
    update public.referrals set status = 'rejected', reason = 'rejected_on_review' where referred_id = p_referred;
  else
    raise exception 'partners:bad_decision' using errcode = 'P0001';
  end if;
  return jsonb_build_object('status', (select status from public.referral_attributions where referred_id = p_referred));
end $$;
revoke all on function public.referral_review(uuid, text, text) from public, anon, authenticated;
grant execute on function public.referral_review(uuid, text, text) to service_role;

-- ───────────────────────── tracked links ─────────────────────────
create or replace function public.referral_link_create(p_owner uuid, p_moment text, p_channel text, p_campaign text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cap int := coalesce((select (value)::int from private.settings where key = 'referral_link_cap'), 60);
  v_code text; v_id uuid; v_tries int := 0; v_moment text := coalesce(nullif(p_moment, ''), 'general');
  v_channel text := coalesce(nullif(p_channel, ''), 'direct'); v_campaign text := coalesce(p_campaign, '');
begin
  if not exists (select 1 from public.profiles where id = p_owner) then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  select id, code into v_id, v_code from public.referral_links
    where owner_id = p_owner and moment = v_moment and channel = v_channel and campaign = v_campaign and ambassador_id is null and share_id is null and revoked_at is null;
  if v_id is not null then return jsonb_build_object('linkId', v_id, 'code', v_code, 'created', false); end if;
  if (select count(*) from public.referral_links where owner_id = p_owner and revoked_at is null) >= v_cap then raise exception 'partners:link_cap' using errcode = 'P0001'; end if;
  loop
    v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    begin
      insert into public.referral_links (code, owner_id, moment, channel, campaign) values (v_code, p_owner, v_moment, v_channel, v_campaign) returning id into v_id;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1;
      if v_tries > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('linkId', v_id, 'code', v_code, 'created', true);
end $$;
revoke all on function public.referral_link_create(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.referral_link_create(uuid, text, text, text) to service_role;

-- A link visit: increments an anonymous daily counter and answers whether the code is valid. Nothing about the visitor is stored.
create or replace function public.referral_link_visit(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from public.referral_resolve(p_code);
  if r.referrer is null then return jsonb_build_object('valid', false); end if;
  if r.link is not null then
    insert into public.referral_link_visits (link_id, day, visits) values (r.link, (now() at time zone 'utc')::date, 1)
    on conflict (link_id, day) do update set visits = public.referral_link_visits.visits + 1;
  end if;
  return jsonb_build_object('valid', true, 'tracked', r.link is not null);
end $$;
revoke all on function public.referral_link_visit(text) from public, anon, authenticated;
grant execute on function public.referral_link_visit(text) to service_role;

-- ───────────────────────── what the invite page shows ─────────────────────────
-- Same keys as before (confirmed, stage, rewarded) so existing clients keep working; "confirmed" now means ACTIVATED.
create or replace function public.my_referral_progress() returns json
language plpgsql security definer set search_path = public as $$
declare
  v_activated int; v_joined int;
  v_goal int := (select (value)::int from private.settings where key = 'referral_goal');
  v_stage int;
begin
  select count(*) filter (where status = 'activated'), count(*) filter (where status <> 'rejected') into v_activated, v_joined
    from public.referral_attributions where referrer_id = auth.uid();
  v_stage := case
    when v_activated >= v_goal then 5
    when v_activated >= v_goal * 0.75 then 4
    when v_activated >= v_goal * 0.45 then 3
    when v_activated >= v_goal * 0.2 then 2
    when v_activated >= greatest(1, v_goal * 0.05) then 1
    else 0 end;
  return json_build_object('confirmed', v_activated, 'activated', v_activated, 'joined', v_joined, 'stage', v_stage,
    'rewarded', exists (select 1 from public.referral_rewards where referrer_id = auth.uid()));
end $$;
revoke all on function public.my_referral_progress() from public, anon;
grant execute on function public.my_referral_progress() to authenticated;

-- ───────────────────────── admin review queue ─────────────────────────
-- Held accounts for a human to release or reject. Admin-only (the server checks ADMIN_EMAILS first). Internal ids only: no email, no name.
create or replace function public.referral_admin_held(p_limit int default 100) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('referredId', referred_id, 'referrerId', referrer_id, 'reason', reason, 'channel', channel, 'campaign', campaign, 'signedUpAt', signed_up_at) order by signed_up_at desc), '[]'::jsonb)
  from (select * from public.referral_attributions where status = 'held' order by signed_up_at desc limit least(greatest(p_limit, 1), 500)) h
$$;
revoke all on function public.referral_admin_held(int) from public, anon, authenticated;
grant execute on function public.referral_admin_held(int) to service_role;
