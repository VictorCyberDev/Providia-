-- Lead qualification (0114). Run after 01_reconcile_to_repo.sql.

begin;
-- Lead qualification for admin outreach. EXTENDS growth_outreach (0067/0078); no second outreach table.
--
-- Rule: nothing is drafted, approved or sent to a provider unless the latest lead dossier for that provider is QUALIFIED and recent (14 days).
-- A dossier records the evidence, the criteria, the offer and the conversion plan. The scoring logic is in src/domain/leads/qualification.ts;
-- the database enforces the invariants it cannot be talked out of: a qualified dossier needs an offer, a plan, a contact that passes every outreach
-- rule right now, a score of at least 55 and some evidence; dossiers are append-only; and the outreach gate refuses content without one.
--
-- Setting private.settings 'outreach_requires_dossier' (default true) switches the gate. It exists so older SQL tests can run without a dossier;
-- production keeps it on.
--
-- Rollback: drop trigger growth_outreach_dossier_gate on growth_outreach; alter table growth_outreach drop column dossier_id; drop functions leads_*;
--   drop table lead_dossiers; delete from private.settings where key = 'outreach_requires_dossier'.

insert into private.settings (key, value) values ('outreach_requires_dossier', 'true'::jsonb) on conflict (key) do nothing;

create table public.lead_dossiers (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null references public.opportunity_providers (id) on update cascade on delete restrict,
  contact_id bigint references public.provider_contacts (id) on delete restrict,
  state text not null check (state in ('qualified', 'needs_research', 'not_now', 'not_a_fit')),
  reason text not null check (length(btrim(reason)) between 1 and 600),
  score int not null check (score between 0 and 100),
  criteria jsonb not null check (jsonb_typeof(criteria) = 'array'),
  evidence jsonb not null check (jsonb_typeof(evidence) = 'array'),
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array'),
  offer text check (offer is null or offer in ('opportunity_feed', 'funding_intelligence', 'readiness_resources', 'roadmap')),
  conversion jsonb check (conversion is null or jsonb_typeof(conversion) = 'object'),
  assessed_by text not null check (length(btrim(assessed_by)) > 0),
  assessed_at timestamptz not null default now(),
  superseded_at timestamptz,
  constraint lead_dossiers_qualified_complete check (
    state <> 'qualified' or (score >= 55 and offer is not null and conversion is not null and contact_id is not null and jsonb_array_length(evidence) >= 3
      and nullif(btrim(conversion->>'goal'), '') is not null and nullif(btrim(conversion->>'ask'), '') is not null and nullif(btrim(conversion->>'rationale'), '') is not null)
  )
);
create unique index lead_dossiers_current on public.lead_dossiers (provider_id) where superseded_at is null;
create index lead_dossiers_state on public.lead_dossiers (state, assessed_at desc) where superseded_at is null;
alter table public.lead_dossiers enable row level security;
revoke all on table public.lead_dossiers from public, anon, authenticated;

-- Append-only: the only permitted change is stamping superseded_at.
create or replace function public.lead_dossiers_immutable() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'leads:dossier_is_append_only' using errcode = 'P0001'; end if;
  if (to_jsonb(new) - 'superseded_at') is distinct from (to_jsonb(old) - 'superseded_at') then raise exception 'leads:dossier_is_append_only' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger lead_dossiers_immutable before update or delete on public.lead_dossiers for each row execute function public.lead_dossiers_immutable();

alter table public.growth_outreach add column if not exists dossier_id uuid references public.lead_dossiers (id) on delete restrict;
create index if not exists growth_outreach_dossier on public.growth_outreach (dossier_id) where dossier_id is not null;

-- 'ok' when the provider's latest dossier is qualified and recent, otherwise a reason code.
create or replace function public.leads_dossier_ok(p_provider text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select case when d.state <> 'qualified' then 'dossier_not_qualified' when d.assessed_at < now() - interval '14 days' then 'dossier_stale' else 'ok' end
    from public.lead_dossiers d where d.provider_id = p_provider and d.superseded_at is null
  ), 'dossier_required')
$$;
revoke all on function public.leads_dossier_ok(text) from public, anon, authenticated;
grant execute on function public.leads_dossier_ok(text) to service_role, growth_owner;

-- ───────────────────────── the gate on outreach content ─────────────────────────
create or replace function public.growth_outreach_dossier_gate() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_provider text; v_on boolean; v_code text; v_d public.lead_dossiers%rowtype; v_leaving boolean; v_approving boolean;
begin
  v_on := coalesce((select (value)::boolean from private.settings where key = 'outreach_requires_dossier'), true);
  if not v_on then return new; end if;
  v_leaving := (tg_op = 'UPDATE' and old.status = 'planned' and new.status = 'sent');
  v_approving := new.approval_state = 'approved' and (tg_op = 'INSERT' or old.approval_state <> 'approved');
  -- Drafted content (it has a utility) is what needs a dossier. Operator notes without a utility are not outreach content.
  if not (new.utility is not null and (tg_op = 'INSERT' or v_leaving or v_approving)) then return new; end if;
  if new.status not in ('planned', 'sent') then return new; end if;
  select provider_id into v_provider from public.growth_partners where id = new.partner_id;
  if v_provider is null then raise exception 'growth:dossier_required' using errcode = 'P0001'; end if;
  v_code := public.leads_dossier_ok(v_provider);
  if v_code <> 'ok' then raise exception 'growth:%', v_code using errcode = 'P0001'; end if;
  select * into v_d from public.lead_dossiers where provider_id = v_provider and superseded_at is null;
  if new.dossier_id is null then raise exception 'growth:dossier_required' using errcode = 'P0001'; end if;
  if tg_op = 'INSERT' and (new.dossier_id <> v_d.id or new.contact_id is distinct from v_d.contact_id or new.utility is distinct from v_d.offer) then raise exception 'growth:dossier_mismatch' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke all on function public.growth_outreach_dossier_gate() from public, anon, authenticated;
create trigger growth_outreach_dossier_gate before insert or update on public.growth_outreach for each row execute function public.growth_outreach_dossier_gate();

-- ───────────────────────── facts the scoring needs from the database ─────────────────────────
-- Counts that touch people (visits, saves, application starts) are hidden (null) below 5, so a tiny count never identifies anyone.
create or replace function public.leads_provider_facts(p_provider text, p_paths text[], p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 7), 90); v_paths text[] := coalesce(p_paths, '{}');
  v_cycles int; v_years jsonb; v_first date; v_vd int; v_sv int; v_ap int; v_contact record; v_part uuid; v_last record; v_widget boolean;
begin
  if not exists (select 1 from public.opportunity_providers where id = p_provider) then raise exception 'leads:not_found' using errcode = 'P0001'; end if;
  select count(*)::int, coalesce(jsonb_agg(distinct extract(year from coalesce(c.deadline, c.opens_on))::int) filter (where coalesce(c.deadline, c.opens_on) is not null), '[]'::jsonb), min(c.created_at)::date
    into v_cycles, v_years, v_first
    from public.opportunity_cycles c join public.opportunity_programmes p on p.id = c.programme_id
   where p.provider_id = p_provider and c.status <> 'rejected';

  select count(distinct (visitor, at::date))::int into v_vd from public.analytics_events where kind = 'view' and path = any (v_paths) and at > now() - make_interval(days => v_days);
  select count(*)::int into v_sv from public.analytics_events where kind = 'event' and name = 'save_scholarship' and path = any (v_paths) and at > now() - make_interval(days => v_days);
  select count(*)::int into v_ap from public.analytics_events where kind = 'event' and name = 'start_application' and path = any (v_paths) and at > now() - make_interval(days => v_days);

  select id into v_part from public.growth_partners where provider_id = p_provider;
  -- The best partnership contact: one that passes every rule, else the first one with its blocker.
  select c.id, c.kind, public.partners_provider_blockers(p_provider, c.id, case c.kind when 'email' then 'email' when 'form_url' then 'form' else 'call' end, v_part, null) as blocker
    into v_contact
    from public.provider_contacts c where c.provider_id = p_provider and c.purpose = 'partnership'
   order by (public.partners_provider_blockers(p_provider, c.id, case c.kind when 'email' then 'email' when 'form_url' then 'form' else 'call' end, v_part, null) = 'ok') desc, (c.kind = 'email') desc, c.id limit 1;

  select o.status, coalesce(o.replied_at, o.updated_at) as at into v_last
    from public.growth_outreach o where o.partner_id = v_part and o.status in ('replied', 'agreed', 'declined', 'no_response') order by o.updated_at desc limit 1;
  select exists (select 1 from public.widget_partner_keys k where k.partner_id = v_part and k.status = 'active') into v_widget;

  return jsonb_build_object(
    'history', jsonb_build_object('cycles', coalesce(v_cycles, 0), 'years', v_years, 'firstSeen', v_first),
    'demand', jsonb_build_object('days', v_days, 'visitorDays', case when v_vd >= 5 then v_vd end, 'saves', case when v_sv >= 5 then v_sv end, 'applyStarts', case when v_ap >= 5 then v_ap end),
    'contact', case when v_contact.id is null then null else jsonb_build_object('id', v_contact.id, 'kind', v_contact.kind, 'blocker', v_contact.blocker) end,
    'relationship', jsonb_build_object(
      'priorOutreach', coalesce((select count(*) from public.growth_outreach o where o.partner_id = v_part and o.status <> 'planned'), 0),
      'lastOutcome', coalesce(v_last.status, 'none'), 'lastOutcomeAt', v_last.at,
      'suppressed', exists (select 1 from public.partner_suppressions s where s.scope = 'provider' and s.value = lower(p_provider)),
      'openOutreach', exists (select 1 from public.growth_outreach o where o.partner_id = v_part and o.status in ('planned', 'sent')),
      'widgetActive', coalesce(v_widget, false)));
end $$;
revoke all on function public.leads_provider_facts(text, text[], int) from public, anon, authenticated;
grant execute on function public.leads_provider_facts(text, text[], int) to service_role;

-- ───────────────────────── recording a dossier ─────────────────────────
create or replace function public.leads_record_dossier(
  p_provider text, p_contact bigint, p_state text, p_reason text, p_score int, p_criteria jsonb, p_evidence jsonb, p_questions jsonb, p_offer text, p_conversion jsonb, p_actor text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_part uuid; v_kind text; v_block text;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'leads:actor_required' using errcode = 'P0001'; end if;
  if p_state = 'qualified' then
    -- The contact must pass every outreach rule at the moment of qualification, whatever the caller computed.
    select kind into v_kind from public.provider_contacts where id = p_contact and provider_id = p_provider;
    if v_kind is null then raise exception 'leads:contact_not_provider' using errcode = 'P0001'; end if;
    select id into v_part from public.growth_partners where provider_id = p_provider;
    v_block := public.partners_provider_blockers(p_provider, p_contact, case v_kind when 'email' then 'email' when 'form_url' then 'form' else 'call' end, v_part, null);
    if v_block <> 'ok' then raise exception 'leads:%', v_block using errcode = 'P0001'; end if;
    if exists (select 1 from public.growth_outreach o where o.partner_id = v_part and o.status in ('planned', 'sent')) then raise exception 'leads:outreach_already_open' using errcode = 'P0001'; end if;
  end if;
  update public.lead_dossiers set superseded_at = now() where provider_id = p_provider and superseded_at is null;
  insert into public.lead_dossiers (provider_id, contact_id, state, reason, score, criteria, evidence, questions, offer, conversion, assessed_by)
  values (p_provider, p_contact, p_state, p_reason, p_score, p_criteria, p_evidence, coalesce(p_questions, '[]'::jsonb), p_offer, p_conversion, p_actor) returning id into v_id;
  return jsonb_build_object('dossierId', v_id, 'state', p_state);
end $$;
revoke all on function public.leads_record_dossier(text, bigint, text, text, int, jsonb, jsonb, jsonb, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.leads_record_dossier(text, bigint, text, text, int, jsonb, jsonb, jsonb, text, jsonb, text) to service_role;

-- Draft from a qualified dossier. The utility and contact come from the dossier, not from the caller.
create or replace function public.leads_draft_outreach(p_dossier uuid, p_subject text, p_body text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare d public.lead_dossiers%rowtype; v_part uuid; v_kind text; v_id uuid; v_key text := 'ptr-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16); v_code text;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'leads:actor_required' using errcode = 'P0001'; end if;
  select * into d from public.lead_dossiers where id = p_dossier;
  if not found then raise exception 'leads:not_found' using errcode = 'P0001'; end if;
  if d.superseded_at is not null then raise exception 'leads:dossier_superseded' using errcode = 'P0001'; end if;
  v_code := public.leads_dossier_ok(d.provider_id);
  if v_code <> 'ok' then raise exception 'leads:%', v_code using errcode = 'P0001'; end if;
  select kind into v_kind from public.provider_contacts where id = d.contact_id;
  v_part := public.partners_ensure_partner(d.provider_id);
  insert into public.growth_outreach (partner_id, outreach_key, channel, status, topic, utility, contact_id, subject, body, summary, dossier_id)
  values (v_part, v_key, case v_kind when 'email' then 'email' when 'form_url' then 'form' else 'call' end, 'planned', 'lead-' || replace(d.offer, '_', '-'), d.offer, d.contact_id, p_subject, p_body,
          left('drafted by ' || p_actor || ' from qualified dossier ' || d.id::text, 2000), d.id) returning id into v_id;
  return jsonb_build_object('outreachId', v_id, 'contentHash', (select content_hash from public.growth_outreach where id = v_id));
end $$;
revoke all on function public.leads_draft_outreach(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.leads_draft_outreach(uuid, text, text, text) to service_role;

-- A person records how a sent message went. Declined also suppresses the provider (existing trigger).
create or replace function public.leads_record_outcome(p_outreach uuid, p_outcome text, p_note text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.growth_outreach%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'leads:actor_required' using errcode = 'P0001'; end if;
  if p_outcome not in ('replied', 'agreed', 'declined', 'no_response') then raise exception 'leads:bad_outcome' using errcode = 'P0001'; end if;
  select * into o from public.growth_outreach where id = p_outreach for update;
  if not found then raise exception 'leads:not_found' using errcode = 'P0001'; end if;
  if o.status not in ('sent', 'replied') then raise exception 'leads:bad_transition' using errcode = 'P0001'; end if;
  update public.growth_outreach set status = p_outcome, replied_at = case when p_outcome in ('replied', 'agreed', 'declined') then coalesce(replied_at, now()) else replied_at end,
         summary = left(coalesce(summary, '') || E'\n' || p_outcome || ' (' || p_actor || '): ' || coalesce(p_note, ''), 2000) where id = p_outreach;
  return jsonb_build_object('outreachId', p_outreach, 'status', p_outcome);
end $$;
revoke all on function public.leads_record_outcome(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.leads_record_outcome(uuid, text, text, text) to service_role;

-- ───────────────────────── admin read models ─────────────────────────
create or replace function public.leads_queue(p_limit int default 100) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x->>'state', (x->>'score')::int desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'dossierId', d.id, 'providerId', d.provider_id, 'providerName', p.name, 'state', d.state, 'reason', d.reason, 'score', d.score,
      'offer', d.offer, 'conversion', d.conversion, 'criteria', d.criteria, 'evidence', d.evidence, 'questions', d.questions,
      'assessedAt', d.assessed_at, 'assessedBy', d.assessed_by,
      'outreach', (select jsonb_build_object('id', o.id, 'status', o.status, 'approvalState', o.approval_state, 'subject', o.subject, 'body', o.body, 'contentHash', o.content_hash, 'sentAt', o.sent_at, 'repliedAt', o.replied_at)
                     from public.growth_outreach o where o.dossier_id = d.id order by o.created_at desc limit 1)
    ) as x
    from public.lead_dossiers d join public.opportunity_providers p on p.id = d.provider_id
    where d.superseded_at is null order by d.assessed_at desc limit least(greatest(p_limit, 1), 500)
  ) q
$$;
revoke all on function public.leads_queue(int) from public, anon, authenticated;
grant execute on function public.leads_queue(int) to service_role;

-- Outreach log: who was contacted, what was sent, what happened. Aggregates and provider names only (no personal data is stored here).
create or replace function public.leads_outreach_log(p_days int default 90, p_limit int default 100) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by (x->>'at') desc), '[]'::jsonb) from (
    select jsonb_build_object('outreachId', o.id, 'providerName', gp.name, 'providerId', gp.provider_id, 'utility', o.utility, 'status', o.status, 'dispatch', o.dispatch,
             'sentAt', o.sent_at, 'repliedAt', o.replied_at, 'approvedBy', o.approved_by, 'at', coalesce(o.sent_at, o.created_at), 'followUpDue',
             (o.status = 'sent' and o.sent_at < now() - interval '10 days')) as x
    from public.growth_outreach o join public.growth_partners gp on gp.id = o.partner_id
    where o.dossier_id is not null and o.created_at > now() - make_interval(days => least(greatest(p_days, 1), 365))
    order by o.created_at desc limit least(greatest(p_limit, 1), 500)
  ) q
$$;
revoke all on function public.leads_outreach_log(int, int) from public, anon, authenticated;
grant execute on function public.leads_outreach_log(int, int) to service_role;

-- Pipeline counts for the briefing.
create or replace function public.leads_pipeline() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'byState', coalesce((select jsonb_object_agg(state, n) from (select state, count(*) n from public.lead_dossiers where superseded_at is null group by state) s), '{}'::jsonb),
    'qualifiedUndrafted', (select count(*) from public.lead_dossiers d where d.superseded_at is null and d.state = 'qualified' and d.assessed_at > now() - interval '14 days'
                            and not exists (select 1 from public.growth_outreach o where o.dossier_id = d.id)),
    'draftsAwaitingApproval', (select count(*) from public.growth_outreach o where o.dossier_id is not null and o.status = 'planned' and o.approval_state = 'draft'),
    'approvedNotSent', (select count(*) from public.growth_outreach o where o.dossier_id is not null and o.status = 'planned' and o.approval_state = 'approved'),
    'sentAwaitingReply', (select count(*) from public.growth_outreach o where o.dossier_id is not null and o.status = 'sent'),
    'followUpsDue', (select count(*) from public.growth_outreach o where o.dossier_id is not null and o.status = 'sent' and o.sent_at < now() - interval '10 days'),
    'replies30d', (select count(*) from public.growth_outreach o where o.dossier_id is not null and o.status in ('replied', 'agreed') and o.replied_at > now() - interval '30 days'),
    'agreed30d', (select count(*) from public.growth_outreach o where o.dossier_id is not null and o.status = 'agreed' and o.replied_at > now() - interval '30 days'),
    'declined30d', (select count(*) from public.growth_outreach o where o.dossier_id is not null and o.status = 'declined' and o.replied_at > now() - interval '30 days'))
$$;
revoke all on function public.leads_pipeline() from public, anon, authenticated;
grant execute on function public.leads_pipeline() to service_role;

-- ───────────────────────── what users interact with ─────────────────────────
-- Top pages and feature events over a window. Buckets below 5 visitor-days are removed (not merged), and how many were hidden is reported.
create or replace function public.briefing_interactions(p_days int default 7) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_days int := least(greatest(coalesce(p_days, 7), 1), 90); v_pages jsonb; v_events jsonb; v_hidden_pages int; v_hidden_events int;
begin
  with p as (select path, count(distinct (visitor, at::date))::int n from public.analytics_events where kind = 'view' and at > now() - make_interval(days => v_days) and path !~ '^/(admin|api)' group by path)
  select coalesce(jsonb_agg(jsonb_build_object('path', path, 'visitorDays', n) order by n desc) filter (where n >= 5), '[]'::jsonb), count(*) filter (where n < 5) into v_pages, v_hidden_pages from (select * from p order by n desc limit 400) t;
  with e as (select name, count(distinct (visitor, at::date))::int n from public.analytics_events where kind = 'event' and name is not null and at > now() - make_interval(days => v_days) group by name)
  select coalesce(jsonb_agg(jsonb_build_object('event', name, 'visitorDays', n) order by n desc) filter (where n >= 5), '[]'::jsonb), count(*) filter (where n < 5) into v_events, v_hidden_events from e;
  return jsonb_build_object('days', v_days, 'pages', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements(v_pages) x limit 15) q),
    'events', v_events, 'hiddenPages', v_hidden_pages, 'hiddenEvents', v_hidden_events, 'floor', 5);
end $$;
revoke all on function public.briefing_interactions(int) from public, anon, authenticated;
grant execute on function public.briefing_interactions(int) to service_role;

-- Alert de-duplication: an urgent alert with the same key is not sent again within its quiet period.
create table public.briefing_log (
  id bigserial primary key,
  kind text not null check (kind in ('urgent', 'daily')),
  alert_key text not null check (length(alert_key) between 1 and 120),
  sent_at timestamptz not null default now(),
  dry_run boolean not null default true
);
create index briefing_log_key on public.briefing_log (alert_key, sent_at desc);
alter table public.briefing_log enable row level security;
revoke all on table public.briefing_log from public, anon, authenticated;
create or replace function public.briefing_claim(p_kind text, p_key text, p_quiet_hours int, p_dry boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_kind not in ('urgent', 'daily') then raise exception 'leads:bad_kind' using errcode = 'P0001'; end if;
  if exists (select 1 from public.briefing_log where alert_key = p_key and dry_run = p_dry and sent_at > now() - make_interval(hours => greatest(p_quiet_hours, 1))) then return false; end if;
  insert into public.briefing_log (kind, alert_key, dry_run) values (p_kind, p_key, p_dry);
  return true;
end $$;
revoke all on function public.briefing_claim(text, text, int, boolean) from public, anon, authenticated;
grant execute on function public.briefing_claim(text, text, int, boolean) to service_role;

-- Daily briefing at 07:35 UTC (08:35 Lagos). The route sends nothing unless BRIEFING_SEND=1.
select cron.schedule('briefing-daily', '35 7 * * *', $$select private.call_collector('briefing/daily')$$);
select cron.schedule('briefing-urgent', '5 * * * *', $$select private.call_collector('briefing/urgent')$$);

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000055', '0114_lead_qualification') on conflict do nothing;
commit;
