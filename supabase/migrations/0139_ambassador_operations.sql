-- 0139 Ambassador OS operations: independent provisioning checks, campaign / resource / mission administration, commission and payout
-- accounting with reconciliation, notification administration, and the five remaining notification events.
--
-- Additive except two deliberate relaxations, both listed in the rollback:
--   * ambassador_campaigns.status gains 'paused';
--   * commission_ledger_payout_reference_uq (unique payout_reference over ALL partners, 0121) becomes unique over non-ambassador partners only,
--     because ONE real bank transfer legitimately pays several commission rows. For ambassadors the uniqueness of the transfer reference is
--     enforced on ambassador_payouts.transfer_reference, and a ledger row can only become 'paid' through a payout (trigger below).
--
-- Rollback (in this order):
--   drop trigger ambassador_first_mission_notify on public.ambassador_missions; drop trigger ambassador_mission_verified_notify on public.ambassador_missions;
--   drop trigger ambassador_rank_check_attribution on public.referral_attributions; drop trigger ambassador_commission_notify on public.commission_ledger;
--   drop trigger ambassador_payout_notify on public.commission_ledger; drop trigger ambassador_ledger_payout_guard on public.commission_ledger;
--   drop the functions created here (ambassador_%); drop table public.ambassador_payouts after clearing commission_ledger.payout_id;
--   alter table public.commission_ledger drop column payout_id, drop column clawback_resolved_at, drop column clawback_resolved_by, drop column clawback_note; alter table public.ambassadors drop column level_rank_seen;
--   alter table public.ambassador_commission_policies drop column min_payout_minor;
--   drop index commission_ledger_payout_reference_uq; create unique index commission_ledger_payout_reference_uq on public.commission_ledger (payout_reference) where payout_reference is not null;  -- only if no duplicates
--   restore the status checks of ambassador_campaigns (draft, live, ended) and ambassador_notifications (0138), and ambassador_transition / ambassador_provisioning from 0138.

-- ───────────────────────── 1. provisioning: independent readiness checks ─────────────────────────
-- "Provisioned" used to mean "has a mission". It now means every REQUIRED check below passes on its own evidence.
create or replace function public.ambassador_ensure_link(p_ambassador uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; v_campaign text; v_id uuid; v_code text; v_tries int := 0;
begin
  select * into a from public.ambassadors where id = p_ambassador;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  select slug into v_campaign from public.ambassador_campaigns
   where status = 'live' and (starts_on is null or starts_on <= current_date) and (ends_on is null or ends_on >= current_date)
   order by case when slug = 'ambassador-evergreen' then 0 else 1 end, starts_on desc nulls last, created_at asc limit 1;
  if v_campaign is null then return jsonb_build_object('created', false, 'reason', 'no_live_campaign'); end if;
  select id, code into v_id, v_code from public.referral_links
   where owner_id = a.user_id and ambassador_id = a.id and moment = 'general' and channel = 'campus' and campaign = v_campaign and share_id is null and revoked_at is null;
  if v_id is not null then return jsonb_build_object('linkId', v_id, 'code', v_code, 'created', false, 'campaign', v_campaign); end if;
  loop
    v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    begin
      insert into public.referral_links (code, owner_id, moment, channel, campaign, ambassador_id) values (v_code, a.user_id, 'general', 'campus', v_campaign, a.id) returning id into v_id;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1; if v_tries > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('linkId', v_id, 'code', v_code, 'created', true, 'campaign', v_campaign);
end $$;
revoke all on function public.ambassador_ensure_link(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_ensure_link(uuid) to service_role;

create or replace function public.ambassador_provision_check(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, auth, pg_temp as $$
declare
  a public.ambassadors%rowtype; u record; v_checks jsonb := '[]'::jsonb; v_ready boolean;
  v_missions int; v_campaigns int; v_resources int; v_links int; v_good_links int;
begin
  select * into a from public.ambassadors where id = p_id;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  select id, email, email_confirmed_at, deleted_at, banned_until into u from auth.users where id = a.user_id;
  v_checks := v_checks || jsonb_build_object('key', 'account', 'required', true,
    'ok', u.id is not null and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until < now()),
    'detail', case when u.id is null then 'no sign-in account' when u.deleted_at is not null then 'account deleted' when u.banned_until is not null and u.banned_until >= now() then 'account blocked'
                   when u.email_confirmed_at is null then 'email not verified' else 'verified account can sign in' end);
  v_checks := v_checks || jsonb_build_object('key', 'identity', 'required', true, 'ok', u.id is not null and lower(u.email) = lower(a.applicant_email),
    'detail', case when u.id is null then 'no account' when lower(u.email) = lower(a.applicant_email) then 'application email matches the account' else 'application email differs from the account email' end);
  v_checks := v_checks || jsonb_build_object('key', 'profile', 'required', true, 'ok', exists (select 1 from public.profiles where id = a.user_id), 'detail', 'member profile exists');
  v_checks := v_checks || jsonb_build_object('key', 'permission', 'required', true, 'ok', a.status in ('approved', 'active', 'paused'),
    'detail', 'status is ' || a.status || case when a.status in ('approved', 'active', 'paused') then ': workspace access allowed' else ': no workspace access' end);
  select count(*) into v_campaigns from public.ambassador_campaigns where status = 'live' and (starts_on is null or starts_on <= current_date) and (ends_on is null or ends_on >= current_date);
  v_checks := v_checks || jsonb_build_object('key', 'campaign', 'required', true, 'ok', v_campaigns > 0, 'detail', v_campaigns || ' live campaign(s)');
  select count(*) into v_missions from public.ambassador_missions where ambassador_id = a.id and status in ('assigned', 'in_progress', 'submitted', 'verified');
  v_checks := v_checks || jsonb_build_object('key', 'missions', 'required', true, 'ok', v_missions > 0, 'detail', v_missions || ' mission(s) assigned');
  select count(*) filter (where l.revoked_at is null),
         count(*) filter (where l.revoked_at is null and l.code ~ '^[a-z0-9]{10}$' and l.owner_id = a.user_id and exists (select 1 from public.ambassador_campaigns c where c.slug = l.campaign and c.status = 'live'))
    into v_links, v_good_links from public.referral_links l where l.ambassador_id = a.id;
  v_checks := v_checks || jsonb_build_object('key', 'referral_link', 'required', true, 'ok', v_good_links > 0,
    'detail', v_good_links || ' canonical link(s) in a live campaign' || case when v_links > v_good_links then ' (' || (v_links - v_good_links) || ' other)' else '' end);
  select count(distinct resource_id) into v_resources from public.ambassador_resource_versions where status = 'approved';
  v_checks := v_checks || jsonb_build_object('key', 'resources', 'required', false, 'ok', v_resources > 0, 'detail', v_resources || ' approved resource(s) available');
  select bool_and((c->>'ok')::boolean) filter (where (c->>'required')::boolean) into v_ready from jsonb_array_elements(v_checks) c;
  return jsonb_build_object('ready', coalesce(v_ready, false), 'provisioned', coalesce(v_ready, false), 'missionsAssigned', v_missions, 'liveCampaigns', v_campaigns,
    'approvedResources', v_resources, 'links', v_links, 'checks', v_checks);
end $$;
revoke all on function public.ambassador_provision_check(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_provision_check(uuid) to service_role;

-- Same name and result keys as 0138 (provisioned, missionsAssigned, ...) plus ready + checks, so readers keep working.
create or replace function public.ambassador_provisioning(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, auth, pg_temp as $$ select public.ambassador_provision_check(p_id) $$;
revoke all on function public.ambassador_provisioning(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_provisioning(uuid) to service_role;

-- Idempotent: assigns the first mission, makes sure a canonical link exists, and returns the INDEPENDENT readiness verdict. Safe to re-run (admin "re-provision").
create or replace function public.ambassador_provision(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, auth, pg_temp as $$
declare a public.ambassadors%rowtype;
begin
  select * into a from public.ambassadors where id = p_id;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if a.status not in ('approved', 'active', 'paused') then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  perform public.ambassador_assign_onboarding(p_id);
  perform public.ambassador_sync_auto_missions(p_id);
  perform public.ambassador_ensure_link(p_id);
  return public.ambassador_provision_check(p_id);
end $$;
revoke all on function public.ambassador_provision(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_provision(uuid) to service_role;

-- Approval now provisions through ambassador_provision and returns the independent verdict.
create or replace function public.ambassador_transition(p_id uuid, p_to text, p_actor text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; v_from text; v_campaign text; v_link jsonb := null; v_prov jsonb := null;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into a from public.ambassadors where id = p_id for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  v_from := a.status;
  if p_to not in ('applied', 'approved', 'active', 'paused', 'rejected') then raise exception 'partners:invalid_status' using errcode = 'P0001'; end if;
  if not ((v_from = 'applied' and p_to in ('approved', 'rejected')) or (v_from = 'approved' and p_to in ('active', 'paused'))
       or (v_from = 'active' and p_to = 'paused') or (v_from = 'paused' and p_to in ('active', 'rejected'))) then
    raise exception 'partners:bad_transition' using errcode = 'P0001';
  end if;
  if p_to = 'rejected' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'partners:reason_required' using errcode = 'P0001'; end if;
  if p_to = 'active' then
    select slug into v_campaign from public.ambassador_campaigns
     where status = 'live' and (starts_on is null or starts_on <= current_date) and (ends_on is null or ends_on >= current_date)
     order by case when slug = 'ambassador-evergreen' then 0 else 1 end, starts_on desc nulls last, created_at asc limit 1;
    if v_campaign is null then raise exception 'partners:campaign_not_live' using errcode = 'P0001'; end if;
  end if;
  update public.ambassadors set status = p_to,
    decided_by = case when p_to in ('approved', 'rejected') then p_actor else decided_by end,
    decided_at = case when p_to in ('approved', 'rejected') then now() else decided_at end,
    activated_at = case when p_to = 'active' then coalesce(activated_at, now()) else activated_at end,
    paused_at = case when p_to = 'paused' then now() when p_to = 'active' then null else paused_at end,
    note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 500), ''), note), last_program_activity_at = now(), updated_at = now() where id = p_id;
  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note) values (p_id, v_from, p_to, p_actor, left(p_note, 500));
  if p_to = 'approved' then v_prov := public.ambassador_provision(p_id); end if;
  if p_to = 'active' then v_link := public.ambassador_link_create(a.user_id, v_campaign, 'campus'); end if;
  return jsonb_build_object('ambassadorId', p_id, 'userId', a.user_id, 'from', v_from, 'status', p_to, 'campaign', v_campaign, 'referral', v_link,
    'provisioning', coalesce(v_prov, public.ambassador_provision_check(p_id)));
end $$;
revoke all on function public.ambassador_transition(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_transition(uuid, text, text, text) to service_role;

-- ───────────────────────── 2. campaigns: pause + performance ─────────────────────────
alter table public.ambassador_campaigns drop constraint if exists ambassador_campaigns_status_check;
alter table public.ambassador_campaigns add constraint ambassador_campaigns_status_check check (status in ('draft', 'live', 'paused', 'ended'));

create or replace function public.ambassador_admin_campaigns() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'slug', c.slug, 'name', c.name, 'description', c.description, 'status', c.status, 'startsOn', c.starts_on, 'endsOn', c.ends_on,
    'createdBy', c.created_by, 'createdAt', c.created_at,
    'links', (select count(*) from public.referral_links l where l.campaign = c.slug and l.ambassador_id is not null and l.revoked_at is null),
    'ambassadors', (select count(distinct l.ambassador_id) from public.referral_links l where l.campaign = c.slug and l.ambassador_id is not null and l.revoked_at is null),
    'visits', (select coalesce(sum(v.visits), 0) from public.referral_link_visits v join public.referral_links l on l.id = v.link_id where l.campaign = c.slug and l.ambassador_id is not null),
    'signups', (select count(*) from public.referral_attributions r where r.campaign = c.slug and r.ambassador_id is not null and r.status in ('pending', 'activated')),
    'activated', (select count(*) from public.referral_attributions r where r.campaign = c.slug and r.ambassador_id is not null and r.status = 'activated'),
    'held', (select count(*) from public.referral_attributions r where r.campaign = c.slug and r.ambassador_id is not null and r.status = 'held')
  ) order by c.created_at desc), '[]'::jsonb) from public.ambassador_campaigns c
$$;
revoke all on function public.ambassador_admin_campaigns() from public, anon, authenticated;
grant execute on function public.ambassador_admin_campaigns() to service_role;

-- ───────────────────────── 3. resources: versions + distribution ─────────────────────────
create or replace function public.ambassador_admin_resources() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'slug', r.slug, 'kind', r.kind, 'title', r.title, 'createdAt', r.created_at,
    'versions', (select coalesce(jsonb_agg(jsonb_build_object('version', v.version, 'status', v.status, 'body', v.body, 'assetUrl', v.asset_url,
                 'approvedBy', v.approved_by, 'approvedAt', v.approved_at, 'createdAt', v.created_at) order by v.version desc), '[]'::jsonb)
                 from public.ambassador_resource_versions v where v.resource_id = r.id),
    'liveVersion', (select max(v.version) from public.ambassador_resource_versions v where v.resource_id = r.id and v.status = 'approved'),
    'distributedTo', case when exists (select 1 from public.ambassador_resource_versions v where v.resource_id = r.id and v.status = 'approved')
                          then (select count(*) from public.ambassadors where status = 'active') else 0 end
  ) order by r.created_at desc), '[]'::jsonb) from public.ambassador_resources r
$$;
revoke all on function public.ambassador_admin_resources() from public, anon, authenticated;
grant execute on function public.ambassador_admin_resources() to service_role;

-- ───────────────────────── 4. missions: templates, assignment, evidence queue ─────────────────────────
-- System missions (metadata.auto_metric) are verified by the platform from real activity; an admin can pause or retire them but never redefine them,
-- and cannot create new auto-verified ones. Admin-created missions are manual-evidence missions reviewed by a person.
create or replace function public.ambassador_mission_template_upsert(p_key text, p_name text, p_description text, p_objective text, p_metric text,
  p_target numeric, p_points int, p_status text, p_metadata jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_existing public.ambassador_mission_templates%rowtype; v_meta jsonb := coalesce(p_metadata, '{}'::jsonb);
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  if p_key !~ '^[a-z0-9][a-z0-9-]{1,59}$' or length(btrim(coalesce(p_name, ''))) not between 3 and 120 or length(btrim(coalesce(p_description, ''))) not between 10 and 600
     or length(btrim(coalesce(p_objective, ''))) not between 10 and 400 or p_target is null or p_target <= 0 or p_target > 100000 or p_points is null or p_points not between 0 and 1000
     or coalesce(p_status, 'active') not in ('active', 'paused', 'retired') or jsonb_typeof(v_meta) <> 'object' or v_meta ? 'auto_metric' or v_meta ? 'sequence' then
    raise exception 'partners:invalid' using errcode = 'P0001';
  end if;
  select * into v_existing from public.ambassador_mission_templates where mission_key = p_key for update;
  if found then
    if v_existing.metadata ? 'auto_metric' then
      update public.ambassador_mission_templates set status = coalesce(p_status, status) where id = v_existing.id;   -- system mission: status only
      return jsonb_build_object('templateId', v_existing.id, 'created', false, 'systemMission', true);
    end if;
    update public.ambassador_mission_templates set name = btrim(p_name), description = btrim(p_description), objective = btrim(p_objective), target_metric = coalesce(nullif(btrim(p_metric), ''), target_metric),
      default_target = p_target, points = p_points, status = coalesce(p_status, status), metadata = v_meta where id = v_existing.id;
    return jsonb_build_object('templateId', v_existing.id, 'created', false);
  end if;
  insert into public.ambassador_mission_templates (mission_key, name, description, objective, target_metric, default_target, points, status, metadata)
  values (p_key, btrim(p_name), btrim(p_description), btrim(p_objective), coalesce(nullif(btrim(p_metric), ''), 'manual_evidence'), p_target, p_points, coalesce(p_status, 'active'),
          v_meta || jsonb_build_object('created_by', p_actor, 'evidence', coalesce(v_meta->>'evidence', 'A short note and, where possible, a link or screenshot.')))
  returning id into v_id;
  return jsonb_build_object('templateId', v_id, 'created', true);
end $$;
revoke all on function public.ambassador_mission_template_upsert(text, text, text, text, text, numeric, int, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.ambassador_mission_template_upsert(text, text, text, text, text, numeric, int, text, jsonb, text) to service_role;

create or replace function public.ambassador_mission_assign(p_ambassador uuid, p_template uuid, p_target numeric, p_due timestamptz, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; t public.ambassador_mission_templates%rowtype; v_id uuid;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into a from public.ambassadors where id = p_ambassador for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if a.status not in ('approved', 'active') then raise exception 'partners:not_active_ambassador' using errcode = 'P0001'; end if;
  select * into t from public.ambassador_mission_templates where id = p_template;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if t.status <> 'active' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  if exists (select 1 from public.ambassador_missions m where m.ambassador_id = a.id and m.template_id = t.id and m.status in ('assigned', 'in_progress', 'submitted')) then
    raise exception 'partners:already_assigned' using errcode = 'P0001';
  end if;
  if p_due is not null and p_due < now() then raise exception 'partners:invalid' using errcode = 'P0001'; end if;
  insert into public.ambassador_missions (ambassador_id, template_id, due_at, target_value)
  values (a.id, t.id, p_due, coalesce(p_target, t.default_target)) returning id into v_id;
  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note) values (a.id, a.status, a.status, p_actor, left('mission assigned: ' || t.mission_key, 500));
  return jsonb_build_object('missionId', v_id, 'ambassadorId', a.id);
end $$;
revoke all on function public.ambassador_mission_assign(uuid, uuid, numeric, timestamptz, text) from public, anon, authenticated;
grant execute on function public.ambassador_mission_assign(uuid, uuid, numeric, timestamptz, text) to service_role;

create or replace function public.ambassador_admin_mission_templates() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'key', t.mission_key, 'name', t.name, 'description', t.description, 'objective', t.objective, 'metric', t.target_metric,
    'target', t.default_target, 'points', t.points, 'status', t.status, 'system', t.metadata ? 'auto_metric', 'evidence', t.metadata->>'evidence',
    'assigned', (select count(*) from public.ambassador_missions m where m.template_id = t.id),
    'verified', (select count(*) from public.ambassador_missions m where m.template_id = t.id and m.status = 'verified'))
    order by (t.metadata ? 'auto_metric') desc, coalesce((t.metadata->>'sequence')::int, 999), t.created_at), '[]'::jsonb)
  from public.ambassador_mission_templates t
$$;
revoke all on function public.ambassador_admin_mission_templates() from public, anon, authenticated;
grant execute on function public.ambassador_admin_mission_templates() to service_role;

-- The review queue WITH the evidence text (the earlier admin APIs did not return it).
create or replace function public.ambassador_admin_missions(p_status text default null, p_limit int default 100) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(q.x order by q.sort_key), '[]'::jsonb) from (
    select jsonb_build_object('id', m.id, 'status', m.status, 'ambassadorId', a.id, 'ambassador', a.applicant_name, 'institution', a.institution,
      'key', t.mission_key, 'name', t.name, 'points', t.points, 'metric', t.target_metric, 'system', t.metadata ? 'auto_metric', 'target', m.target_value, 'actual', m.actual_value,
      'assignedAt', m.assigned_at, 'dueAt', m.due_at, 'completedAt', m.completed_at,
      'evidence', jsonb_build_object('note', m.evidence->>'note', 'link', m.evidence->>'link', 'submittedAt', m.evidence->>'submittedAt', 'reviewedBy', m.evidence->>'reviewedBy',
                                     'reviewedAt', m.evidence->>'reviewedAt', 'reviewNote', m.evidence->>'reviewNote', 'verification', m.evidence->>'verification')) as x,
      (case m.status when 'submitted' then 0 when 'in_progress' then 1 when 'assigned' then 2 else 3 end, m.assigned_at) as sort_key
    from public.ambassador_missions m join public.ambassadors a on a.id = m.ambassador_id join public.ambassador_mission_templates t on t.id = m.template_id
    where p_status is null or m.status = p_status order by 2 limit greatest(1, least(coalesce(p_limit, 100), 300))
  ) q
$$;
revoke all on function public.ambassador_admin_missions(text, int) from public, anon, authenticated;
grant execute on function public.ambassador_admin_missions(text, int) to service_role;

-- ───────────────────────── 5. commissions, payouts, reconciliation ─────────────────────────
alter table public.ambassador_commission_policies add column if not exists min_payout_minor bigint not null default 0 check (min_payout_minor >= 0);

create table if not exists public.ambassador_payouts (
  id uuid primary key default gen_random_uuid(),
  ambassador_id uuid not null references public.ambassadors (id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'requested' check (status in ('requested', 'approved', 'paid', 'rejected')),
  requested_at timestamptz not null default now(),
  decided_by text, decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  transfer_reference text check (transfer_reference is null or transfer_reference ~ '^[A-Za-z0-9._:/-]{6,120}$'),   -- the real bank / provider transfer id
  paid_at timestamptz, paid_by text,
  constraint ambassador_payouts_paid_evidence check (status <> 'paid' or (transfer_reference is not null and paid_at is not null and nullif(btrim(paid_by), '') is not null)),
  constraint ambassador_payouts_decided check (status = 'requested' or (nullif(btrim(decided_by), '') is not null and decided_at is not null))
);
create unique index if not exists ambassador_payouts_transfer_reference_uq on public.ambassador_payouts (transfer_reference) where transfer_reference is not null;
create unique index if not exists ambassador_payouts_one_open on public.ambassador_payouts (ambassador_id) where status in ('requested', 'approved');
create index if not exists ambassador_payouts_ambassador on public.ambassador_payouts (ambassador_id, requested_at desc);
alter table public.ambassador_payouts enable row level security;
revoke all on table public.ambassador_payouts from public, anon, authenticated;

alter table public.commission_ledger add column if not exists payout_id uuid references public.ambassador_payouts (id);
create index if not exists commission_ledger_payout on public.commission_ledger (payout_id) where payout_id is not null;
drop index if exists public.commission_ledger_payout_reference_uq;
create unique index if not exists commission_ledger_payout_reference_uq on public.commission_ledger (payout_reference) where payout_reference is not null and partner_kind <> 'ambassador';

-- An ambassador commission can only become 'paid' when its payout is itself PAID with the same transfer reference (so the reference and the amount are
-- reconciled), never row by row.
create or replace function public.ambassador_ledger_payout_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.partner_kind = 'ambassador' and new.state = 'paid' and old.state is distinct from 'paid'
     and not exists (select 1 from public.ambassador_payouts p where p.id = new.payout_id and p.status = 'paid' and p.transfer_reference is not distinct from new.payout_reference) then
    raise exception 'partners:payout_required' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.ambassador_ledger_payout_guard() from public, anon, authenticated;
drop trigger if exists ambassador_ledger_payout_guard on public.commission_ledger;
create trigger ambassador_ledger_payout_guard before update of state on public.commission_ledger for each row execute function public.ambassador_ledger_payout_guard();

-- Clawback: a refund marks an already-PAID commission 'reversed' (state only; payout_reference and paid_at stay as evidence that money left). That row is
-- "clawback owed" until an admin records how it was resolved (recovered, offset against future earnings, or written off) with a note. Nothing is silent.
alter table public.commission_ledger add column if not exists clawback_resolved_at timestamptz;
alter table public.commission_ledger add column if not exists clawback_resolved_by text;
alter table public.commission_ledger add column if not exists clawback_note text check (clawback_note is null or length(clawback_note) between 10 and 500);
do $$ begin
  alter table public.commission_ledger add constraint commission_clawback_resolution_check
    check ((clawback_resolved_at is null and clawback_resolved_by is null and clawback_note is null) or (clawback_resolved_at is not null and nullif(btrim(clawback_resolved_by), '') is not null and clawback_note is not null));
exception when duplicate_object then null; end $$;

create or replace function public.ambassador_commission_clawback_resolve(p_id bigint, p_actor text, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.commission_ledger%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  if length(btrim(coalesce(p_note, ''))) not between 10 and 500 then raise exception 'partners:reason_required' using errcode = 'P0001'; end if;
  select * into l from public.commission_ledger where id = p_id and partner_kind = 'ambassador' for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if l.state <> 'reversed' or l.paid_at is null or l.clawback_resolved_at is not null then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  update public.commission_ledger set clawback_resolved_at = now(), clawback_resolved_by = p_actor, clawback_note = btrim(p_note), updated_at = now() where id = p_id;
  return jsonb_build_object('id', p_id, 'resolved', true);
end $$;
revoke all on function public.ambassador_commission_clawback_resolve(bigint, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_commission_clawback_resolve(bigint, text, text) to service_role;

create or replace function public.ambassador_commission_approve(p_ids bigint[], p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n int;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 200 then raise exception 'partners:invalid' using errcode = 'P0001'; end if;
  update public.commission_ledger l set state = 'approved', updated_at = now()
   where l.id = any (p_ids) and l.partner_kind = 'ambassador' and l.state = 'held'
     and exists (select 1 from public.payments p where p.reference = l.payment_reference and p.status = 'success' and p.refunded_at is null);
  get diagnostics v_n = row_count;
  return jsonb_build_object('approved', v_n, 'skipped', cardinality(p_ids) - v_n);
end $$;
revoke all on function public.ambassador_commission_approve(bigint[], text) from public, anon, authenticated;
grant execute on function public.ambassador_commission_approve(bigint[], text) to service_role;

create or replace function public.ambassador_earnings(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; v_profile jsonb; v_policy record;
begin
  select * into a from public.ambassadors where user_id = p_user;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  v_profile := public.ambassador_program_profile(p_user);
  select version, min_payout_minor, direct_rate_bps, first_payment_only, min_level_key into v_policy from public.ambassador_commission_policies
   where status = 'approved' and effective_from <= now() order by effective_from desc limit 1;
  return jsonb_build_object(
    'earningsEnabled', coalesce((v_profile->'currentLevel'->>'earningsEnabled')::boolean, false), 'status', a.status,
    'policy', case when v_policy.version is null then null else jsonb_build_object('version', v_policy.version, 'minPayoutMinor', v_policy.min_payout_minor, 'firstPaymentOnly', v_policy.first_payment_only, 'minLevel', v_policy.min_level_key) end,
    'balances', coalesce((select jsonb_agg(jsonb_build_object('currency', b.currency, 'held', b.held, 'approved', b.approved, 'paid', b.paid, 'reversed', b.reversed, 'available', b.available))
       from (select currency,
               coalesce(sum(amount_minor) filter (where state = 'held'), 0) held, coalesce(sum(amount_minor) filter (where state = 'approved'), 0) approved,
               coalesce(sum(amount_minor) filter (where state = 'paid'), 0) paid, coalesce(sum(amount_minor) filter (where state = 'reversed'), 0) reversed,
               coalesce(sum(amount_minor) filter (where state = 'approved' and payout_id is null), 0) available
             from public.commission_ledger where partner_kind = 'ambassador' and partner_id = a.id::text group by currency) b), '[]'::jsonb),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'amountMinor', p.amount_minor, 'currency', p.currency, 'status', p.status, 'requestedAt', p.requested_at,
       'decidedAt', p.decided_at, 'decisionNote', p.decision_note, 'transferReference', p.transfer_reference, 'paidAt', p.paid_at) order by p.requested_at desc)
       from public.ambassador_payouts p where p.ambassador_id = a.id), '[]'::jsonb),
    'commissions', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'paymentRef', '…' || right(c.payment_reference, 6), 'baseMinor', c.base_minor, 'currency', c.currency,
       'rateBps', c.rate_bps, 'amountMinor', c.amount_minor, 'state', c.state, 'policyVersion', c.policy_version, 'createdAt', c.created_at, 'payoutId', c.payout_id) order by c.created_at desc)
       from (select * from public.commission_ledger where partner_kind = 'ambassador' and partner_id = a.id::text order by created_at desc limit 100) c), '[]'::jsonb));
end $$;
revoke all on function public.ambassador_earnings(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_earnings(uuid) to service_role;

create or replace function public.ambassador_payout_request(p_user uuid, p_currency text default 'NGN') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; v_profile jsonb; v_sum bigint; v_min bigint := 0; v_id uuid; v_cur text := upper(coalesce(nullif(btrim(p_currency), ''), 'NGN'));
begin
  select * into a from public.ambassadors where user_id = p_user for update;
  if not found or a.status <> 'active' then raise exception 'partners:not_active_ambassador' using errcode = 'P0001'; end if;
  v_profile := public.ambassador_program_profile(p_user);
  if not coalesce((v_profile->'currentLevel'->>'earningsEnabled')::boolean, false) then raise exception 'partners:earnings_locked' using errcode = 'P0001'; end if;
  select coalesce(min_payout_minor, 0) into v_min from public.ambassador_commission_policies where status = 'approved' and effective_from <= now() order by effective_from desc limit 1;
  select coalesce(sum(amount_minor), 0) into v_sum from public.commission_ledger where partner_kind = 'ambassador' and partner_id = a.id::text and state = 'approved' and payout_id is null and currency = v_cur;
  if v_sum <= 0 then raise exception 'partners:nothing_to_pay' using errcode = 'P0001'; end if;
  if v_sum < coalesce(v_min, 0) then raise exception 'partners:below_minimum' using errcode = 'P0001'; end if;
  begin
    insert into public.ambassador_payouts (ambassador_id, amount_minor, currency) values (a.id, v_sum, v_cur) returning id into v_id;
  exception when unique_violation then raise exception 'partners:payout_open' using errcode = 'P0001';
  end;
  update public.commission_ledger set payout_id = v_id, updated_at = now()
   where partner_kind = 'ambassador' and partner_id = a.id::text and state = 'approved' and payout_id is null and currency = v_cur;
  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note) values (a.id, a.status, a.status, 'applicant', 'payout requested');
  return jsonb_build_object('payoutId', v_id, 'amountMinor', v_sum, 'currency', v_cur);
end $$;
revoke all on function public.ambassador_payout_request(uuid, text) from public, anon, authenticated;
grant execute on function public.ambassador_payout_request(uuid, text) to service_role;

create or replace function public.ambassador_payout_decide(p_id uuid, p_decision text, p_actor text, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.ambassador_payouts%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'partners:bad_decision' using errcode = 'P0001'; end if;
  select * into p from public.ambassador_payouts where id = p_id for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if p.status <> 'requested' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  if p_decision = 'reject' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'partners:reason_required' using errcode = 'P0001'; end if;
  update public.ambassador_payouts set status = case p_decision when 'approve' then 'approved' else 'rejected' end, decided_by = p_actor, decided_at = now(), decision_note = left(nullif(btrim(coalesce(p_note, '')), ''), 500) where id = p_id;
  if p_decision = 'reject' then update public.commission_ledger set payout_id = null, updated_at = now() where payout_id = p_id and state = 'approved'; end if;
  return jsonb_build_object('payoutId', p_id, 'status', case p_decision when 'approve' then 'approved' else 'rejected' end);
end $$;
revoke all on function public.ambassador_payout_decide(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_payout_decide(uuid, text, text, text) to service_role;

-- The money moves OUTSIDE this system. This records that it did, against the real transfer reference, and refuses if the numbers no longer add up.
create or replace function public.ambassador_payout_mark_paid(p_id uuid, p_transfer_reference text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.ambassador_payouts%rowtype; v_sum bigint; v_rows int; v_ref text := btrim(coalesce(p_transfer_reference, ''));
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  if v_ref !~ '^[A-Za-z0-9._:/-]{6,120}$' then raise exception 'partners:evidence_required' using errcode = 'P0001'; end if;
  select * into p from public.ambassador_payouts where id = p_id for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if p.status <> 'approved' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  select coalesce(sum(amount_minor), 0), count(*) into v_sum, v_rows from public.commission_ledger where payout_id = p_id and state = 'approved';
  if v_sum <> p.amount_minor or v_rows = 0 then raise exception 'partners:payout_stale' using errcode = 'P0001'; end if;   -- a refund reversed a row since the request: reject and request again
  begin
    update public.ambassador_payouts set status = 'paid', transfer_reference = v_ref, paid_at = now(), paid_by = p_actor where id = p_id;
  exception when unique_violation then raise exception 'partners:payout_reference_conflict' using errcode = 'P0001';
  end;
  update public.commission_ledger set state = 'paid', payout_reference = v_ref, paid_at = now(), paid_by = p_actor, updated_at = now() where payout_id = p_id and state = 'approved';
  return jsonb_build_object('payoutId', p_id, 'status', 'paid', 'rows', v_rows, 'amountMinor', v_sum);
end $$;
revoke all on function public.ambassador_payout_mark_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_payout_mark_paid(uuid, text, text) to service_role;

create or replace function public.ambassador_payout_summary(p_payout uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('payoutId', p.id, 'ambassadorId', p.ambassador_id, 'amountMinor', p.amount_minor, 'currency', p.currency, 'status', p.status,
    'transferReference', p.transfer_reference, 'paidAt', p.paid_at, 'rows', (select count(*) from public.commission_ledger l where l.payout_id = p.id))
  from public.ambassador_payouts p where p.id = p_payout
$$;
revoke all on function public.ambassador_payout_summary(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_payout_summary(uuid) to service_role;

create or replace function public.ambassador_admin_payouts(p_status text default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'ambassadorId', a.id, 'ambassador', a.applicant_name, 'institution', a.institution, 'amountMinor', p.amount_minor, 'currency', p.currency,
    'status', p.status, 'requestedAt', p.requested_at, 'decidedBy', p.decided_by, 'decidedAt', p.decided_at, 'decisionNote', p.decision_note, 'transferReference', p.transfer_reference,
    'paidAt', p.paid_at, 'paidBy', p.paid_by, 'rows', (select count(*) from public.commission_ledger l where l.payout_id = p.id),
    'rowsSum', (select coalesce(sum(l.amount_minor), 0) from public.commission_ledger l where l.payout_id = p.id and l.state in ('approved', 'paid'))) order by p.requested_at desc), '[]'::jsonb)
  from public.ambassador_payouts p join public.ambassadors a on a.id = p.ambassador_id where p_status is null or p.status = p_status
$$;
revoke all on function public.ambassador_admin_payouts(text) from public, anon, authenticated;
grant execute on function public.ambassador_admin_payouts(text) to service_role;

create or replace function public.ambassador_admin_commissions(p_state text default null, p_limit int default 200) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(r order by r.created_at desc) from (
        select l.id, l.state, l.amount_minor as "amountMinor", l.base_minor as "baseMinor", l.currency, l.rate_bps as "rateBps", l.policy_version as "policyVersion", l.payment_reference as "paymentReference",
               l.payout_reference as "payoutReference", l.payout_id as "payoutId", l.created_at, l.paid_at as "paidAt", l.paid_by as "paidBy", a.id as "ambassadorId", a.applicant_name as ambassador, a.institution,
               p.status as "paymentStatus", p.refunded_at as "refundedAt",
               (l.state = 'reversed' and l.paid_at is not null) as "paidThenReversed", l.clawback_resolved_at as "clawbackResolvedAt", l.clawback_resolved_by as "clawbackResolvedBy", l.clawback_note as "clawbackNote"
          from public.commission_ledger l left join public.ambassadors a on a.id::text = l.partner_id left join public.payments p on p.reference = l.payment_reference
         where l.partner_kind = 'ambassador' and (p_state is null or l.state = p_state) order by l.created_at desc limit greatest(1, least(coalesce(p_limit, 200), 500))) r), '[]'::jsonb),
    'totals', coalesce((select jsonb_agg(jsonb_build_object('state', t.state, 'currency', t.currency, 'amountMinor', t.amt, 'rows', t.n)) from (
        select state, currency, sum(amount_minor) amt, count(*) n from public.commission_ledger where partner_kind = 'ambassador' group by state, currency) t), '[]'::jsonb))
$$;
revoke all on function public.ambassador_admin_commissions(text, int) from public, anon, authenticated;
grant execute on function public.ambassador_admin_commissions(text, int) to service_role;

-- Reconciliation: every finding is a statement about real rows. Counts are over ALL offending rows; only the sample is limited. Nothing is repaired here; a human decides.
create or replace function public.ambassador_recon_item(p_key text, p_severity text, p_detail text, p_ids text[]) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object('key', p_key, 'severity', p_severity, 'detail', p_detail, 'count', coalesce(cardinality(p_ids), 0), 'sample', to_jsonb((coalesce(p_ids, '{}'::text[]))[1:20]))
$$;
revoke all on function public.ambassador_recon_item(text, text, text, text[]) from public, anon, authenticated;
grant execute on function public.ambassador_recon_item(text, text, text, text[]) to service_role;

create or replace function public.ambassador_commission_reconciliation() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v jsonb := '[]'::jsonb; ids text[];
begin
  select coalesce(array_agg(l.id::text order by l.id), '{}') into ids from public.commission_ledger l where l.partner_kind = 'ambassador'
     and not exists (select 1 from public.payments p where p.reference = l.payment_reference and p.status in ('success', 'refunded'));
  v := v || public.ambassador_recon_item('orphan_payment', 'high', 'ambassador commissions whose payment reference is not a recorded successful payment', ids);

  select coalesce(array_agg(l.id::text order by l.id), '{}') into ids from public.commission_ledger l join public.payments p on p.reference = l.payment_reference
     where l.partner_kind = 'ambassador' and l.state in ('held', 'approved', 'paid') and (p.refunded_at is not null or p.status = 'refunded');
  v := v || public.ambassador_recon_item('refunded_not_reversed', 'high', 'commissions still live on a refunded payment (paid ones need a clawback decision)', ids);

  select coalesce(array_agg(id::text order by id), '{}') into ids from public.commission_ledger where partner_kind = 'ambassador' and amount_minor <> floor(base_minor * rate_bps / 10000.0);
  v := v || public.ambassador_recon_item('amount_mismatch', 'high', 'amount differs from floor(base x rate)', ids);

  select coalesce(array_agg(l.id::text order by l.id), '{}') into ids from public.commission_ledger l join public.payments p on p.reference = l.payment_reference
     where l.partner_kind = 'ambassador' and p.amount_kobo is not null and l.base_minor <> p.amount_kobo;
  v := v || public.ambassador_recon_item('base_mismatch', 'high', 'commission base differs from the recorded payment amount', ids);

  select coalesce(array_agg(x.payment_reference order by x.payment_reference), '{}') into ids from (select payment_reference from public.commission_ledger where partner_kind = 'ambassador' group by payment_reference having count(*) > 1) x;
  v := v || public.ambassador_recon_item('duplicate_for_payment', 'high', 'a payment earned an ambassador commission more than once', ids);

  select coalesce(array_agg(l.id::text order by l.id), '{}') into ids from public.commission_ledger l left join public.ambassador_payouts p on p.id = l.payout_id
     where l.partner_kind = 'ambassador' and l.state = 'paid' and (p.id is null or p.status <> 'paid' or p.transfer_reference is distinct from l.payout_reference);
  v := v || public.ambassador_recon_item('paid_without_payout_evidence', 'high', 'paid commissions not backed by a paid payout with the same transfer reference', ids);

  -- approved payout: its APPROVED rows must add up (a refund since the request makes it stale); paid payout: ALL attached rows (a later clawback keeps its row attached)
  select coalesce(array_agg(p.id::text order by p.requested_at), '{}') into ids from public.ambassador_payouts p
     where (p.status = 'approved' and p.amount_minor <> coalesce((select sum(l.amount_minor) from public.commission_ledger l where l.payout_id = p.id and l.state = 'approved'), 0))
        or (p.status = 'paid' and p.amount_minor <> coalesce((select sum(l.amount_minor) from public.commission_ledger l where l.payout_id = p.id), 0));
  v := v || public.ambassador_recon_item('payout_total_mismatch', 'high', 'payout amount differs from the commission rows attached to it (reject an approved one and request again)', ids);

  select coalesce(array_agg(l.id::text order by l.id), '{}') into ids from public.commission_ledger l
     where l.partner_kind = 'ambassador' and l.state = 'reversed' and l.paid_at is not null and l.clawback_resolved_at is null;
  v := v || public.ambassador_recon_item('clawback_outstanding', 'high', 'a refunded payment had ALREADY been paid out: record how the clawback was resolved (recovered, offset or written off)', ids);

  select coalesce(array_agg(id::text order by id), '{}') into ids from public.commission_ledger where partner_kind = 'ambassador' and policy_version is null;
  v := v || public.ambassador_recon_item('no_policy_version', 'info', 'ambassador commissions created before policy versioning (legacy env rate)', ids);

  return jsonb_build_object('checkedAt', now(), 'ok', not exists (select 1 from jsonb_array_elements(v) f where f->>'severity' = 'high' and (f->>'count')::int > 0), 'findings', v);
end $$;
revoke all on function public.ambassador_commission_reconciliation() from public, anon, authenticated;
grant execute on function public.ambassador_commission_reconciliation() to service_role;

-- ───────────────────────── 6. notification administration + suppression ─────────────────────────
alter table public.ambassador_notifications drop constraint if exists ambassador_notifications_event_type_check;
alter table public.ambassador_notifications add constraint ambassador_notifications_event_type_check check (event_type in (
  'application_received_owner', 'application_received_applicant', 'application_approved_ambassador', 'application_approved_owner',
  'application_rejected_applicant', 'info_requested_applicant', 'info_response_owner',
  'first_mission_assigned', 'mission_verified', 'rank_advanced', 'commission_earned', 'payout_processed'));
alter table public.ambassador_notifications drop constraint if exists ambassador_notifications_status_check;
alter table public.ambassador_notifications add constraint ambassador_notifications_status_check check (status in ('pending', 'processing', 'retry_scheduled', 'sent', 'permanently_failed', 'suppressed'));

-- A program email the person has opted out of (or that no longer applies) is closed as 'suppressed', with the reason, instead of being sent or retried.
create or replace function public.ambassador_notification_suppress(p_id uuid, p_reason text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.ambassador_notifications set status = 'suppressed', last_error = left(coalesce(p_reason, 'suppressed'), 300), locked_at = null, updated_at = now() where id = p_id and status = 'processing'
$$;
revoke all on function public.ambassador_notification_suppress(uuid, text) from public, anon, authenticated;
grant execute on function public.ambassador_notification_suppress(uuid, text) to service_role;

create or replace function public.ambassador_email_allowed(p_ambassador uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (select 1 from public.ambassadors a join public.email_optouts o on o.user_id = a.user_id where a.id = p_ambassador and o.kind = 'digest')
$$;
revoke all on function public.ambassador_email_allowed(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_email_allowed(uuid) to service_role;

create or replace function public.ambassador_notification_list(p_filter text default null, p_limit int default 100) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'ambassadorId', n.ambassador_id, 'ambassador', a.applicant_name, 'institution', a.institution, 'event', n.event_type,
    'recipient', n.recipient_kind, 'status', n.status, 'attempts', n.attempt_count, 'maxAttempts', n.max_attempts, 'provider', n.provider, 'accepted', n.accepted_at is not null,
    'deliveryState', n.delivery_state, 'lastError', n.last_error, 'nextAttemptAt', n.next_attempt_at, 'createdAt', n.created_at, 'alerted', n.alerted_at is not null) order by n.seq desc), '[]'::jsonb)
  from (select * from public.ambassador_notifications x
         where case coalesce(p_filter, 'all') when 'all' then true when 'attention' then x.status in ('retry_scheduled', 'permanently_failed') or x.delivery_state in ('bounced', 'complained')
                    else x.status = p_filter end
         order by x.seq desc limit greatest(1, least(coalesce(p_limit, 100), 300))) n
  join public.ambassadors a on a.id = n.ambassador_id
$$;
revoke all on function public.ambassador_notification_list(text, int) from public, anon, authenticated;
grant execute on function public.ambassador_notification_list(text, int) to service_role;

-- the summary gains the suppressed count
create or replace function public.ambassador_notification_summary() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'pending', count(*) filter (where status = 'pending'), 'processing', count(*) filter (where status = 'processing'),
    'retryScheduled', count(*) filter (where status = 'retry_scheduled'), 'sent', count(*) filter (where status = 'sent'),
    'permanentlyFailed', count(*) filter (where status = 'permanently_failed'), 'suppressed', count(*) filter (where status = 'suppressed'),
    'bounced', count(*) filter (where delivery_state in ('bounced', 'complained')), 'delivered', count(*) filter (where delivery_state = 'delivered'),
    'oldestDueSeconds', coalesce(extract(epoch from now() - min(next_attempt_at) filter (where status in ('pending', 'retry_scheduled')))::int, 0))
  from public.ambassador_notifications
$$;
revoke all on function public.ambassador_notification_summary() from public, anon, authenticated;
grant execute on function public.ambassador_notification_summary() to service_role;

-- ───────────────────────── 7. rank: stored level + advancement detection ─────────────────────────
alter table public.ambassadors add column if not exists level_rank_seen int not null default 1 check (level_rank_seen >= 1);

-- The same selection rule as ambassador_program_profile (0135): activations, verified missions and Plus outcomes against the level thresholds, unless pinned.
create or replace function public.ambassador_current_level(p_ambassador uuid) returns table (level_key text, name text, tagline text, rank int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; v_qau int := 0; v_missions int := 0; v_plus int := 0; v_level public.ambassador_levels%rowtype;
begin
  select * into a from public.ambassadors where id = p_ambassador;
  if not found then return; end if;
  select count(*) filter (where status = 'activated')::int into v_qau from public.referral_attributions where ambassador_id = a.id and status in ('pending', 'activated');
  select greatest(coalesce(max(m.attributed_plus), 0), coalesce(max(case when t.target_metric = 'plus_conversions' and m.status = 'verified' then m.actual_value else 0 end), 0))::int,
         count(*) filter (where m.status = 'verified')::int into v_plus, v_missions
    from public.ambassador_missions m join public.ambassador_mission_templates t on t.id = m.template_id where m.ambassador_id = a.id;
  select * into v_level from public.ambassador_levels l
   where l.active and (a.level_override = l.level_key or a.level_override is null)
     and (a.level_override is not null or (v_qau >= l.min_qualified_activations and v_missions >= l.min_completed_missions and v_plus >= l.min_plus_conversions))
   order by case when a.level_override = l.level_key then 0 else 1 end, l.rank desc limit 1;
  if v_level.level_key is null then select * into v_level from public.ambassador_levels where ambassador_levels.level_key = 'starter'; end if;
  return query select v_level.level_key, v_level.name, v_level.tagline, v_level.rank;
end $$;
revoke all on function public.ambassador_current_level(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_current_level(uuid) to service_role;

-- Records the highest level reached and, once per level, owes the ambassador a recognition email (key rank:<id>:<rank>). Never emails a demotion.
create or replace function public.ambassador_level_check(p_ambassador uuid, p_notify boolean default true) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; l record;
begin
  select * into a from public.ambassadors where id = p_ambassador for update;
  if not found then return null; end if;
  select * into l from public.ambassador_current_level(p_ambassador);
  if l.rank is null or l.rank <= a.level_rank_seen then return a.level_rank_seen; end if;
  update public.ambassadors set level_rank_seen = l.rank, updated_at = now() where id = a.id;
  if p_notify and a.status in ('approved', 'active', 'paused') then
    perform public.ambassador_notification_enqueue(a.id, 'rank_advanced', 'applicant', 'rank:' || a.id::text || ':' || l.rank::text,
      jsonb_build_object('fromRank', a.level_rank_seen, 'toRank', l.rank, 'levelKey', l.level_key, 'levelName', l.name, 'tagline', l.tagline));
  end if;
  return l.rank;
end $$;
revoke all on function public.ambassador_level_check(uuid, boolean) from public, anon, authenticated;
grant execute on function public.ambassador_level_check(uuid, boolean) to service_role;

-- Recovery: catches any advancement a trigger path missed (e.g. a threshold edited later). Idempotent by key.
create or replace function public.ambassador_level_sweep() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_before int; v_after int; v_n int := 0;
begin
  for r in select id, level_rank_seen from public.ambassadors where status in ('approved', 'active', 'paused') loop
    v_after := public.ambassador_level_check(r.id, true);
    if v_after > r.level_rank_seen then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;
revoke all on function public.ambassador_level_sweep() from public, anon, authenticated;
grant execute on function public.ambassador_level_sweep() to service_role;

-- Existing ambassadors start at the level they already hold: no retroactive "congratulations" emails.
do $$ declare r record; begin
  for r in select id from public.ambassadors loop
    update public.ambassadors set level_rank_seen = greatest(1, coalesce((select rank from public.ambassador_current_level(r.id)), 1)) where id = r.id;
  end loop;
end $$;

-- ───────────────────────── 8. triggers: the real causes of the five events ─────────────────────────
-- FIRST MISSION: the first mission ever assigned. Owed 24 h later so it follows the welcome email instead of arriving with it;
-- the worker closes it as suppressed if the ambassador has already started that mission.
create or replace function public.ambassador_first_mission_notify() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.ambassador_mission_templates%rowtype;
begin
  if (select count(*) from public.ambassador_missions where ambassador_id = new.ambassador_id) = 1 then
    select * into t from public.ambassador_mission_templates where id = new.template_id;
    perform public.ambassador_notification_enqueue(new.ambassador_id, 'first_mission_assigned', 'applicant', 'first-mission:' || new.ambassador_id::text,
      jsonb_build_object('missionId', new.id, 'name', t.name, 'objective', t.objective, 'points', t.points), now() + interval '24 hours');
  end if;
  return null;
end $$;
revoke all on function public.ambassador_first_mission_notify() from public, anon, authenticated;
drop trigger if exists ambassador_first_mission_notify on public.ambassador_missions;
create trigger ambassador_first_mission_notify after insert on public.ambassador_missions for each row execute function public.ambassador_first_mission_notify();

-- MISSION VERIFIED (by a person or by the platform from real activity) and then the level re-check.
create or replace function public.ambassador_mission_verified_notify() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.ambassador_mission_templates%rowtype;
begin
  if new.status = 'verified' and old.status is distinct from 'verified' then
    select * into t from public.ambassador_mission_templates where id = new.template_id;
    perform public.ambassador_notification_enqueue(new.ambassador_id, 'mission_verified', 'applicant', 'mission-verified:' || new.id::text,
      jsonb_build_object('missionId', new.id, 'name', t.name, 'points', t.points, 'verification', case when new.evidence->>'verification' = 'system' then 'system' else 'team' end));
    perform public.ambassador_level_check(new.ambassador_id, true);
  end if;
  return null;
end $$;
revoke all on function public.ambassador_mission_verified_notify() from public, anon, authenticated;
drop trigger if exists ambassador_mission_verified_notify on public.ambassador_missions;
create trigger ambassador_mission_verified_notify after update of status on public.ambassador_missions for each row execute function public.ambassador_mission_verified_notify();

-- RANK: new or changed attributions can raise the activation count.
create or replace function public.ambassador_rank_check_attribution() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.ambassador_id is not null then perform public.ambassador_level_check(new.ambassador_id, true); end if;
  return null;
end $$;
revoke all on function public.ambassador_rank_check_attribution() from public, anon, authenticated;
drop trigger if exists ambassador_rank_check_attribution on public.referral_attributions;
create trigger ambassador_rank_check_attribution after insert or update of status on public.referral_attributions for each row execute function public.ambassador_rank_check_attribution();

-- COMMISSION EARNED: a ledger row exists for a verified payment.
create or replace function public.ambassador_commission_notify() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.partner_kind = 'ambassador' and new.partner_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and exists (select 1 from public.ambassadors where id = new.partner_id::uuid) then
    perform public.ambassador_notification_enqueue(new.partner_id::uuid, 'commission_earned', 'applicant', 'commission:' || new.id::text,
      jsonb_build_object('ledgerId', new.id, 'amountMinor', new.amount_minor, 'currency', new.currency, 'state', new.state));
  end if;
  return null;
end $$;
revoke all on function public.ambassador_commission_notify() from public, anon, authenticated;
drop trigger if exists ambassador_commission_notify on public.commission_ledger;
create trigger ambassador_commission_notify after insert on public.commission_ledger for each row execute function public.ambassador_commission_notify();

-- PAYOUT PROCESSED: rows become 'paid' through a payout. One email per payout (key payout:<payout id>), due 2 minutes later so every row of the payout is in.
create or replace function public.ambassador_payout_notify() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.partner_kind = 'ambassador' and new.state = 'paid' and old.state is distinct from 'paid' and new.payout_id is not null and exists (select 1 from public.ambassadors where id = new.partner_id::uuid) then
    perform public.ambassador_notification_enqueue(new.partner_id::uuid, 'payout_processed', 'applicant', 'payout:' || new.payout_id::text, jsonb_build_object('payoutId', new.payout_id), now() + interval '2 minutes');
  end if;
  return null;
end $$;
revoke all on function public.ambassador_payout_notify() from public, anon, authenticated;
drop trigger if exists ambassador_payout_notify on public.commission_ledger;
create trigger ambassador_payout_notify after update of state on public.commission_ledger for each row execute function public.ambassador_payout_notify();
