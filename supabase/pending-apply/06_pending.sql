-- ===== 0080_experiments_registry =====
begin;
-- M28 Growth learning and experimentation: registry, pre-registration gate, allow-list and deny-list.
--
-- EXTENDS the M18 tables growth_hypotheses / growth_experiments (0067) additively: new nullable columns plus a trigger that
--   (a) refuses to let ANY writer, including the older growth_api_record_experiment verb, move an experiment to running or
--       completed unless it is fully pre-registered (hypothesis, predicted direction and minimum effect, primary metric,
--       at least one guardrail, minimum sample and duration, allow-listed surface, truthful variant metadata),
--   (b) freezes every pre-registered field once the experiment has started, so nothing can be redefined after seeing data,
--   (c) keeps two running experiments in one layer from overlapping (mutual exclusion), and
--   (d) makes stopped / completed terminal.
--
-- The allow-list is a table; the DENY list is a function (experiments_surface_deny_rule). tests/unit/experiments-surfaces.spec.ts
-- asserts that this function carries exactly the tokens of src/domain/experiments/surfaces.ts.
--
-- Nothing here touches authentication, payments, eligibility, evidence, certificates or opportunity truth.
-- Rollback: drop trigger growth_experiments_guard on public.growth_experiments; drop the added columns (list below);
--   drop functions experiments_*; drop table public.experiment_surfaces; drop role experiments_owner (after 0081-0084 are rolled back).

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'experiments_owner') then
    create role experiments_owner nologin noinherit;
  end if;
end $$;
grant usage on schema public to experiments_owner;
do $$ begin
  begin execute format('grant experiments_owner to %I', current_user); exception when others then null; end;
end $$;

-- ───────────────────────── allow-list of experimentable surfaces ─────────────────────────
create table public.experiment_surfaces (
  surface_key text primary key check (surface_key ~ '^[a-z]+\.[a-z_]+$'),
  area text not null check (area in ('search', 'product', 'learning', 'conversion', 'distribution', 'referrals', 'partnerships')),
  requires_billing_optin boolean not null default false,
  messages_users boolean not null default false,
  description text not null check (length(description) between 1 and 300)
);
insert into public.experiment_surfaces (surface_key, area, requires_billing_optin, messages_users, description) values
  ('copy.landing_headline', 'conversion', false, false, 'Headline and sub-headline wording on public landing pages (never claims about opportunities).'),
  ('copy.cta_label', 'conversion', false, false, 'Wording of calls to action.'),
  ('copy.empty_state', 'product', false, false, 'Wording of empty and zero-result states.'),
  ('copy.onboarding', 'product', false, false, 'Wording inside onboarding.'),
  ('copy.learn_intro', 'learning', false, false, 'Introductory wording on the learn catalogue (not course content, assessments or results).'),
  ('copy.search_suggestions', 'search', false, false, 'Wording of search prompts and suggestion chips (not result ranking).'),
  ('order.onboarding_steps', 'product', false, false, 'Order of onboarding steps that do not gate eligibility or verification.'),
  ('order.home_modules', 'product', false, false, 'Order of non-authoritative home modules.'),
  ('layout.explore_cards', 'search', false, false, 'Visual layout of listing cards (information shown stays identical).'),
  ('layout.landing_sections', 'conversion', false, false, 'Arrangement of landing page sections.'),
  ('layout.learn_catalogue', 'learning', false, false, 'Visual layout of the learn catalogue.'),
  ('reminder.timing', 'product', false, true, 'When a user-requested reminder is sent (never what it says about a deadline).'),
  ('reminder.copy', 'product', false, true, 'Wording of reminder messages (facts are inserted from canonical data, never varied).'),
  ('distribution.post_copy', 'distribution', false, true, 'Wording of our own social/distribution posts.'),
  ('distribution.post_timing', 'distribution', false, false, 'Posting time of our own distribution jobs.'),
  ('referral.invite_copy', 'referrals', false, true, 'Wording of the invite message and share sheet.'),
  ('partnership.outreach_copy', 'partnerships', false, true, 'Wording of partner outreach we send.'),
  ('pricing.presentation', 'conversion', true, false, 'How plans are presented (layout, wording, ordering). Never price, entitlement or what a plan includes.');

-- ───────────────────────── hard DENY list (mirrors src/domain/experiments/surfaces.ts DENY_RULES) ─────────────────────────
-- One rule per line: ('<rule id>', array['<token>', ...]). A surface, declared touch or parameter NAME containing a token is denied.
create or replace function public.experiments_surface_deny_rule(p text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select r.id
  from (values
    ('scholarship_truth', array['scholarship','opportunity_fact','deadline','award','funding_amount','provider_fact']),
    ('eligibility_truth', array['eligib','qualif']),
    ('verification', array['verif','provenance','source_trust']),
    ('evidence_rules', array['evidence','skill_level']),
    ('readiness_rules', array['readiness']),
    ('mastery_rules', array['mastery','assessment','grading','rubric','completion']),
    ('certificates', array['certificate','credential']),
    ('security', array['security','csrf','rate_limit','captcha','csp','cors']),
    ('authentication', array['auth','login','password','session','token','signin','signup_verification']),
    ('payment_authority', array['payment','paystack','billing','entitle','subscription','price_amount','pricing.amount','pricing.entitlement','plan_gate','paywall_gate']),
    ('scam_analysis', array['scam','risk_score','fraud']),
    ('ranking_truth', array['ranking','priority','fit_score','match_score','plus_status']),
    ('truth_change', array['truth','canonical','ledger'])
  ) as r(id, tokens)
  where exists (select 1 from unnest(r.tokens) t where strpos(lower(btrim(p)), t) > 0)
  limit 1
$$;

-- Every key (at any depth) of a jsonb value; used to scan variant parameter NAMES against the deny list.
create or replace function public.experiments_json_keys(j jsonb) returns setof text
language plpgsql immutable set search_path = public, pg_temp as $$
declare k text; v jsonb; e jsonb;
begin
  if jsonb_typeof(j) = 'object' then
    for k, v in select * from jsonb_each(j) loop
      return next k;
      return query select * from public.experiments_json_keys(v);
    end loop;
  elsif jsonb_typeof(j) = 'array' then
    for e in select * from jsonb_array_elements(j) loop
      return query select * from public.experiments_json_keys(e);
    end loop;
  end if;
end $$;

-- ───────────────────────── additive columns on growth_experiments ─────────────────────────
alter table public.growth_experiments
  add column if not exists surface text,
  add column if not exists unit text check (unit is null or unit in ('anonymous', 'user')),
  add column if not exists layer_key text,
  add column if not exists layer_start int check (layer_start is null or layer_start between 0 and 9999),
  add column if not exists layer_end int check (layer_end is null or layer_end between 1 and 10000),
  add column if not exists salt text,
  add column if not exists population jsonb not null default '{}'::jsonb check (jsonb_typeof(population) = 'object'),
  add column if not exists prediction jsonb check (prediction is null or jsonb_typeof(prediction) = 'object'),
  add column if not exists secondary_metrics jsonb not null default '[]'::jsonb check (jsonb_typeof(secondary_metrics) = 'array'),
  add column if not exists guardrails jsonb not null default '[]'::jsonb check (jsonb_typeof(guardrails) = 'array'),
  add column if not exists min_duration_days int check (min_duration_days is null or min_duration_days >= 1),
  add column if not exists max_duration_days int check (max_duration_days is null or max_duration_days <= 365),
  add column if not exists planned_sample int check (planned_sample is null or planned_sample >= 1),
  add column if not exists alpha_level numeric not null default 0.05 check (alpha_level between 0.001 and 0.1),
  add column if not exists alpha_spending text not null default 'none' check (alpha_spending in ('none', 'obrien_fleming')),
  add column if not exists max_looks int not null default 1 check (max_looks between 1 and 20),
  add column if not exists billing_optin jsonb,
  add column if not exists definition jsonb check (definition is null or jsonb_typeof(definition) = 'object'),
  add column if not exists definition_hash text,
  add column if not exists preregistered_at timestamptz,
  add column if not exists stop_kind text check (stop_kind is null or stop_kind in ('manual', 'guardrail', 'srm', 'data_integrity', 'harm', 'completed')),
  add column if not exists stop_reason text check (stop_reason is null or length(stop_reason) <= 2000);
create index if not exists growth_experiments_layer on public.growth_experiments (layer_key) where status = 'running';

-- ───────────────────────── the pre-registration check ─────────────────────────
-- Returns the list of problems that stop an experiment from being pre-registered. Empty array = complete.
create or replace function public.experiments_prereg_problems(e public.growth_experiments) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  p text[] := '{}';
  v jsonb; g jsonb; t text; k text; s record; n_control int := 0; stmt text; need_trust boolean := false;
begin
  select statement into stmt from public.growth_hypotheses h where h.id = e.hypothesis_id;
  if stmt is null or length(btrim(stmt)) < 20 then p := array_append(p, 'missing_hypothesis'); end if;
  if e.prediction is null or e.prediction->>'direction' is null or e.prediction->>'direction' not in ('increase', 'decrease')
     or coalesce((e.prediction->>'minEffect')::numeric, 0) <= 0 then p := array_append(p, 'missing_prediction'); end if;
  if e.primary_metric is null or length(btrim(e.primary_metric)) < 2 then p := array_append(p, 'missing_primary_metric'); end if;
  if jsonb_array_length(e.guardrails) < 1 then p := array_append(p, 'missing_guardrail'); end if;
  for g in select * from jsonb_array_elements(e.guardrails) loop
    if coalesce(g->>'key', '') = '' or coalesce(g->>'metric', '') = ''
       or g->>'kind' is null or g->>'kind' not in ('trust', 'source_quality', 'accessibility', 'privacy', 'product_clarity')
       or coalesce((g->>'maxAbsoluteHarm')::numeric, 0) <= 0 or coalesce((g->>'minExposurePerVariant')::int, 0) < 100 then
      p := array_append(p, 'bad_guardrail'); exit;
    end if;
  end loop;
  if e.min_sample is null or e.min_sample < 100 then p := array_append(p, 'sample_too_small'); end if;
  if e.planned_sample is null or e.planned_sample < coalesce(e.min_sample, 0) then p := array_append(p, 'bad_sample_plan'); end if;
  if e.min_duration_days is null or e.min_duration_days < 7 then p := array_append(p, 'duration_too_short'); end if;
  if e.max_duration_days is null or e.max_duration_days < coalesce(e.min_duration_days, 0) then p := array_append(p, 'bad_duration_plan'); end if;
  if e.unit is null then p := array_append(p, 'missing_unit'); end if;
  if e.salt is null or length(e.salt) < 8 then p := array_append(p, 'missing_salt'); end if;
  if e.layer_key is null or e.layer_start is null or e.layer_end is null or e.layer_end <= e.layer_start then p := array_append(p, 'bad_layer_range'); end if;
  if (e.alpha_spending = 'none' and e.max_looks > 1) or (e.alpha_spending <> 'none' and e.max_looks < 2) then p := array_append(p, 'sequential_plan'); end if;

  -- surface: allow-list, deny-list, billing opt-in
  if e.surface is null then p := array_append(p, 'missing_surface');
  elsif public.experiments_surface_deny_rule(e.surface) is not null then p := array_append(p, 'denied_surface');
  else
    select * into s from public.experiment_surfaces where surface_key = lower(e.surface);
    if not found then p := array_append(p, 'surface_not_allowed');
    else
      need_trust := s.messages_users;
      if s.requires_billing_optin and (e.billing_optin is null or coalesce(e.billing_optin->>'by', '') = '' or coalesce(e.billing_optin->>'reference', '') = '') then p := array_append(p, 'billing_opt_in_required'); end if;
    end if;
  end if;
  if need_trust and not exists (select 1 from jsonb_array_elements(e.guardrails) x where x->>'kind' = 'trust') then p := array_append(p, 'missing_trust_guardrail'); end if;
  if lower(coalesce(e.surface, '')) = 'pricing.presentation' and not exists (select 1 from jsonb_array_elements(e.guardrails) x where x->>'kind' = 'product_clarity') then p := array_append(p, 'missing_clarity_guardrail'); end if;

  -- variants: truthful metadata on every one
  if jsonb_typeof(e.variants) <> 'array' or jsonb_array_length(e.variants) < 2 then p := array_append(p, 'variant_set');
  else
    for v in select * from jsonb_array_elements(e.variants) loop
      if jsonb_typeof(v) <> 'object' or coalesce(v->>'key', '') = '' or coalesce((v->>'weight')::int, 0) < 1 then p := array_append(p, 'variant_set'); exit; end if;
      if coalesce((v->>'isControl')::boolean, false) then n_control := n_control + 1; end if;
      if coalesce((v->'changesTruth')::boolean, true) then p := array_append(p, 'variant_truth'); end if;
      if coalesce((v->'privacy'->>'collectsNewPersonalData')::boolean, true) then p := array_append(p, 'variant_privacy'); end if;
      if not (coalesce((v->'a11y'->>'keepsFocusIndicators')::boolean, false) and coalesce((v->'a11y'->>'keepsAccessibleLabels')::boolean, false)
              and coalesce((v->'a11y'->>'keepsKeyboardOrder')::boolean, false) and coalesce((v->'a11y'->>'keepsContrast')::boolean, false)) then p := array_append(p, 'variant_accessibility'); end if;
      if not coalesce((v->>'isControl')::boolean, false) and jsonb_array_length(coalesce(v->'touches', '[]'::jsonb)) = 0 then p := array_append(p, 'variant_touches'); end if;
      for t in select jsonb_array_elements_text(coalesce(v->'touches', '[]'::jsonb)) loop
        if public.experiments_surface_deny_rule(t) is not null then p := array_append(p, 'denied_surface');
        elsif not exists (select 1 from public.experiment_surfaces where surface_key = lower(t)) then p := array_append(p, 'surface_not_allowed'); end if;
      end loop;
      for k in select public.experiments_json_keys(coalesce(v->'params', '{}'::jsonb)) loop
        if public.experiments_surface_deny_rule(k) is not null then p := array_append(p, 'denied_surface'); exit; end if;
      end loop;
    end loop;
    if n_control <> 1 then p := array_append(p, 'variant_set'); end if;
  end if;
  return (select coalesce(array_agg(distinct x order by x), '{}') from unnest(p) x);
end $$;

-- ───────────────────────── the guard trigger ─────────────────────────
create or replace function public.experiments_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare problems text[];
begin
  if tg_op = 'UPDATE' and old.status in ('stopped', 'completed') and new.status is distinct from old.status then
    raise exception 'experiments:terminal_status' using errcode = 'P0001';
  end if;
  if new.status in ('running', 'completed') or new.started_at is not null then
    if new.preregistered_at is null then
      raise exception 'experiments:not_preregistered' using errcode = 'P0001';
    end if;
  end if;
  if new.preregistered_at is not null and (tg_op = 'INSERT' or old.preregistered_at is null) then
    problems := public.experiments_prereg_problems(new);
    if array_length(problems, 1) > 0 then
      raise exception 'experiments:prereg_incomplete:%', array_to_string(problems, ',') using errcode = 'P0001';
    end if;
    new.definition_hash := coalesce(new.definition_hash, encode(sha256(convert_to(coalesce(new.definition::text, ''), 'UTF8')), 'hex'));
  end if;
  if new.status = 'running' and (tg_op = 'INSERT' or old.status is distinct from 'running') then
    if exists (select 1 from public.growth_experiments o
               where o.id is distinct from new.id and o.status = 'running' and o.layer_key = new.layer_key
                 and o.layer_start < new.layer_end and new.layer_start < o.layer_end) then
      raise exception 'experiments:layer_overlap' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'UPDATE' and old.preregistered_at is not null then
    if (new.exp_key, new.name, new.hypothesis_id, new.variants, new.primary_metric, new.min_sample, new.surface, new.unit, new.layer_key, new.layer_start,
        new.layer_end, new.salt, new.population, new.prediction, new.secondary_metrics, new.guardrails, new.min_duration_days, new.max_duration_days,
        new.planned_sample, new.alpha_level, new.alpha_spending, new.max_looks, new.billing_optin, new.definition, new.definition_hash, new.preregistered_at, new.started_at)
       is distinct from
       (old.exp_key, old.name, old.hypothesis_id, old.variants, old.primary_metric, old.min_sample, old.surface, old.unit, old.layer_key, old.layer_start,
        old.layer_end, old.salt, old.population, old.prediction, old.secondary_metrics, old.guardrails, old.min_duration_days, old.max_duration_days,
        old.planned_sample, old.alpha_level, old.alpha_spending, old.max_looks, old.billing_optin, old.definition, old.definition_hash, old.preregistered_at, old.started_at) then
      raise exception 'experiments:frozen' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists growth_experiments_guard on public.growth_experiments;
create trigger growth_experiments_guard before insert or update on public.growth_experiments
  for each row execute function public.experiments_guard();

-- ───────────────────────── RLS and grants for the registry ─────────────────────────
alter table public.experiment_surfaces enable row level security;
revoke all on table public.experiment_surfaces from public, anon, authenticated;
create policy experiments_owner_rw on public.experiment_surfaces for all to experiments_owner using (true) with check (true);
grant select on table public.experiment_surfaces to experiments_owner;

-- The experiments role reads and extends ONLY the growth experiment tables (and reads demand evidence to cite it).
do $$
declare t text;
begin
  for t in select unnest(array['growth_experiments', 'growth_hypotheses', 'growth_experiment_outcomes', 'growth_decisions', 'growth_decision_evidence',
                               'growth_demand_observations', 'growth_demand_objects']) loop
    execute format('create policy experiments_owner_rw on public.%I for all to experiments_owner using (true) with check (true)', t);
  end loop;
end $$;
grant select, insert, update on table public.growth_experiments to experiments_owner;
grant select, insert, update on table public.growth_hypotheses to experiments_owner;
grant select, insert on table public.growth_experiment_outcomes to experiments_owner;
grant select, insert on table public.growth_decisions to experiments_owner;
grant select, insert on table public.growth_decision_evidence to experiments_owner;
grant select on table public.growth_demand_observations to experiments_owner;
grant select on table public.growth_demand_objects to experiments_owner;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('experiments_surface_deny_rule', 'experiments_json_keys', 'experiments_prereg_problems', 'experiments_guard') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
    execute format('grant execute on function %s to growth_owner, experiments_owner', f);
  end loop;
end $$;
-- The pre-registration check and the guard run as experiments_owner (definer) so the growth role, which may fire the trigger
-- through the older growth_api_record_experiment verb, never needs a privilege on the allow-list table.
grant create on schema public to experiments_owner;  -- only for the ALTER ... OWNER below; revoked right after
alter function public.experiments_prereg_problems(public.growth_experiments) owner to experiments_owner;
alter function public.experiments_guard() owner to experiments_owner;
revoke create on schema public from experiments_owner;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000034', '0080_experiments_registry') on conflict do nothing;
commit;

-- ===== 0081_experiments_exposure =====
begin;
-- M28: exposures, metric events, idempotency and audit for experiments.
--
-- Privacy: nothing here stores a raw user or anonymous id. `subject_hash` is sha256(experiment salt : subject), computed
-- server-side, so it is not linkable across experiments and adds no new personal data. Metric events are accepted only for
-- an already-exposed subject, on a declared metric, and are counted only after the first exposure.
-- Rollback: drop table public.experiment_metric_events, public.experiment_exposures, public.experiment_idempotency, public.experiment_audit_log.

create table public.experiment_exposures (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  variant text not null check (length(variant) between 1 and 40),
  first_exposed_at timestamptz not null default now(),
  unique (experiment_id, subject_hash)
);
create index experiment_exposures_variant on public.experiment_exposures (experiment_id, variant);

create table public.experiment_metric_events (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null,
  subject_hash text not null,
  metric text not null check (metric ~ '^[a-z][a-z0-9_]{1,59}$'),
  occurred_at timestamptz not null default now(),
  unique (experiment_id, subject_hash, metric),
  foreign key (experiment_id, subject_hash) references public.experiment_exposures (experiment_id, subject_hash)
);
create index experiment_metric_events_metric on public.experiment_metric_events (experiment_id, metric);

create table public.experiment_idempotency (
  verb text not null,
  idem_key text not null check (length(idem_key) between 8 and 128),
  request_hash text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (verb, idem_key)
);

create table public.experiment_audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  verb text not null,
  idem_key text,
  outcome text not null check (outcome in ('ok', 'replayed', 'rejected', 'error', 'rate_limited')),
  http_status int,
  request_hash text,
  detail jsonb not null default '{}'::jsonb
);
create index experiment_audit_log_at on public.experiment_audit_log (at desc);

create or replace function public.experiments_forbid_mutation() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'raise_exception';
end $$;
create trigger experiment_audit_log_append_only before update or delete on public.experiment_audit_log
  for each row execute function public.experiments_forbid_mutation();
create trigger experiment_metric_events_no_update before update on public.experiment_metric_events
  for each row execute function public.experiments_forbid_mutation();
create trigger experiment_exposures_no_update before update on public.experiment_exposures
  for each row execute function public.experiments_forbid_mutation();

do $$
declare t text;
begin
  for t in select unnest(array['experiment_exposures', 'experiment_metric_events', 'experiment_idempotency', 'experiment_audit_log']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy experiments_owner_rw on public.%I for all to experiments_owner using (true) with check (true)', t);
  end loop;
end $$;
grant select, insert on table public.experiment_exposures to experiments_owner;
grant select, insert on table public.experiment_metric_events to experiments_owner;
grant select, insert on table public.experiment_idempotency to experiments_owner;
grant select, insert on table public.experiment_audit_log to experiments_owner;
-- Retention only: raw exposure/event rows of finished experiments can be purged (the analysis snapshots keep the counts).
grant delete on table public.experiment_exposures, public.experiment_metric_events to experiments_owner;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000035', '0081_experiments_exposure') on conflict do nothing;
commit;

-- ===== 0082_experiments_analysis_decisions =====
begin;
-- M28: analysis snapshots, decisions, decision evidence and learning artifacts. All append-only.
--
-- An analysis snapshot freezes the numbers a recommendation was based on (counts, statistics, reasons, the definition hash it
-- was computed against). A decision is recorded against a snapshot and may cite growth_demand_observations ids; it is mirrored
-- into the M18 growth_decisions log when observations are cited. A learning artifact is the deterministic "what we learned".
-- Rollback: drop table public.experiment_learnings, public.experiment_decision_observations, public.experiment_decisions, public.experiment_analyses.

create table public.experiment_analyses (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  taken_at timestamptz not null default clock_timestamp(),
  as_of timestamptz not null,
  definition_hash text not null,
  recommendation text not null check (recommendation in ('ship', 'stop', 'extend', 'inconclusive')),
  blocking boolean not null default false,
  is_interim boolean not null default false,
  information_fraction numeric not null check (information_fraction between 0 and 1),
  winner text,
  reason_codes text[] not null default '{}',
  reasons jsonb not null default '[]'::jsonb check (jsonb_typeof(reasons) = 'array'),
  counts jsonb not null check (jsonb_typeof(counts) = 'object'),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  check (recommendation <> 'ship' or (winner is not null and not blocking))
);
create index experiment_analyses_experiment on public.experiment_analyses (experiment_id, taken_at desc);

create table public.experiment_decisions (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  analysis_id uuid not null references public.experiment_analyses (id),
  decision text not null check (decision in ('ship', 'stop', 'extend', 'inconclusive')),
  override_reason text check (override_reason is null or length(override_reason) >= 20),
  hypothesis_outcome text not null check (hypothesis_outcome in ('supported', 'refuted', 'inconclusive')),
  growth_decision_id uuid references public.growth_decisions (id),
  decided_by text not null default 'operator' check (length(decided_by) between 1 and 120),
  decided_at timestamptz not null default clock_timestamp(),
  unique (analysis_id, decision)
);
create index experiment_decisions_experiment on public.experiment_decisions (experiment_id, decided_at desc);
create index experiment_decisions_growth on public.experiment_decisions (growth_decision_id) where growth_decision_id is not null;

create table public.experiment_decision_observations (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.experiment_decisions (id),
  observation_id uuid not null references public.growth_demand_observations (id),
  unique (decision_id, observation_id)
);
create index experiment_decision_observations_obs on public.experiment_decision_observations (observation_id);

create table public.experiment_learnings (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  decision_id uuid not null unique references public.experiment_decisions (id),
  area text check (area is null or area in ('search', 'product', 'learning', 'conversion', 'distribution', 'referrals', 'partnerships')),
  surface text not null,
  kind text not null check (kind in ('adopt_variant', 'keep_control', 'needs_more_data', 'invalid_experiment', 'guardrail_stop', 'no_conclusion')),
  statement text not null check (length(statement) between 1 and 4000),
  conclusive boolean not null,
  hypothesis_outcome text not null check (hypothesis_outcome in ('supported', 'refuted', 'inconclusive')),
  winner text,
  effect jsonb,
  demand_object_id uuid references public.growth_demand_objects (id),
  created_at timestamptz not null default now(),
  check (not conclusive or kind in ('adopt_variant', 'keep_control'))
);
create index experiment_learnings_experiment on public.experiment_learnings (experiment_id);
create index experiment_learnings_demand on public.experiment_learnings (demand_object_id) where demand_object_id is not null;

do $$
declare t text;
begin
  for t in select unnest(array['experiment_analyses', 'experiment_decisions', 'experiment_decision_observations', 'experiment_learnings']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy experiments_owner_rw on public.%I for all to experiments_owner using (true) with check (true)', t);
    execute format('grant select, insert on table public.%I to experiments_owner', t);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.experiments_forbid_mutation()', t || '_append_only', t);
  end loop;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000036', '0082_experiments_analysis_decisions') on conflict do nothing;
commit;

-- ===== 0083_experiments_api =====
begin;
-- M28: the experiments verb functions (define, start, stop, exposure, metric, counts, analysis snapshot, decision).
--
-- All are SECURITY DEFINER, pinned search_path, owned by experiments_owner (0084) and executable by service_role only.
-- Errors are raised as 'experiments:<code>' so the HTTP layer can map them to 4xx. Every write verb is idempotent: either by
-- an Idempotency-Key (request hash stored, same key + different payload is refused) or by a natural unique key.
-- The SQL re-enforces the rules the TypeScript domain enforces: nothing here trusts the caller to have validated.
-- Rollback: drop every function named experiments_api_* / experiments_idem_* / experiments_need.

create or replace function public.experiments_need(p jsonb, k text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' or p->>k is null or btrim(p->>k) = '' then
    raise exception 'experiments:missing_%', k using errcode = 'P0001';
  end if;
  return p->>k;
end $$;

create or replace function public.experiments_idem_check(p_verb text, p_key text, p_hash text) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare r record;
begin
  if p_key is null or length(p_key) < 8 or length(p_key) > 128 then
    raise exception 'experiments:bad_idempotency_key' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('exp:' || p_verb || ':' || p_key, 0));
  select request_hash, response into r from public.experiment_idempotency where verb = p_verb and idem_key = p_key;
  if not found then return null; end if;
  if r.request_hash <> p_hash then raise exception 'experiments:idempotency_key_reused' using errcode = 'P0001'; end if;
  return r.response || '{"replayed":true}'::jsonb;
end $$;

create or replace function public.experiments_idem_store(p_verb text, p_key text, p_hash text, p_response jsonb) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
begin
  insert into public.experiment_idempotency (verb, idem_key, request_hash, response) values (p_verb, p_key, p_hash, p_response) on conflict do nothing;
  return p_response;
end $$;

-- ───────────────────────── define (draft, pre-registration content complete) ─────────────────────────
create or replace function public.experiments_api_define(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hash text := md5(p::text); v_prev jsonb; d jsonb := p->'definition'; v_hyp uuid; v_exp uuid; e public.growth_experiments; v_problems text[];
begin
  v_prev := public.experiments_idem_check('define', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  if d is null or jsonb_typeof(d) <> 'object' then raise exception 'experiments:missing_definition' using errcode = 'P0001'; end if;
  if exists (select 1 from public.growth_experiments where exp_key = public.experiments_need(d, 'key')) then raise exception 'experiments:exp_key_taken' using errcode = 'P0001'; end if;
  if exists (select 1 from public.growth_hypotheses where hyp_key = 'exp:' || (d->>'key')) then raise exception 'experiments:exp_key_taken' using errcode = 'P0001'; end if;
  insert into public.growth_hypotheses (hyp_key, statement, demand_object_id, status)
  values ('exp:' || (d->>'key'), left(public.experiments_need(d->'hypothesis', 'statement'), 1000), nullif(d->'hypothesis'->>'demandObjectId', '')::uuid, 'open')
  returning id into v_hyp;
  insert into public.growth_experiments (exp_key, hypothesis_id, name, variants, primary_metric, min_sample, status, surface, unit, layer_key, layer_start, layer_end, salt,
      population, prediction, secondary_metrics, guardrails, min_duration_days, max_duration_days, planned_sample, alpha_level, alpha_spending, max_looks, billing_optin, definition)
  values (d->>'key', v_hyp, left(public.experiments_need(d, 'name'), 200), d->'variants', left(public.experiments_need(d->'primaryMetric', 'key'), 80),
      (d->'sample'->>'minPerVariant')::int, 'planned', d->>'surface', d->>'unit', d->'layer'->>'key', (d->'layer'->>'start')::int, (d->'layer'->>'end')::int, d->>'salt',
      coalesce(d->'population', '{}'::jsonb), d->'hypothesis'->'prediction', coalesce(d->'secondaryMetrics', '[]'::jsonb), coalesce(d->'guardrails', '[]'::jsonb),
      (d->'sample'->>'minDurationDays')::int, (d->'sample'->>'maxDurationDays')::int, (d->'sample'->>'plannedPerVariant')::int,
      coalesce((d->'alpha'->>'level')::numeric, 0.05), coalesce(d->'alpha'->>'spending', 'none'), coalesce((d->'alpha'->>'maxLooks')::int, 1), d->'billingOptIn', d)
  returning id into v_exp;
  -- A definition that could never be pre-registered is refused now, not at start.
  select * into e from public.growth_experiments where id = v_exp;
  v_problems := public.experiments_prereg_problems(e);
  if array_length(v_problems, 1) > 0 then
    raise exception 'experiments:prereg_incomplete:%', array_to_string(v_problems, ',') using errcode = 'P0001';
  end if;
  return public.experiments_idem_store('define', p_key, v_hash, jsonb_build_object('experimentId', v_exp, 'hypothesisId', v_hyp, 'status', 'planned', 'startable', true));
end $$;

create or replace function public.experiments_api_start(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid := (public.experiments_need(p, 'experiment_id'))::uuid; e public.growth_experiments;
begin
  v_prev := public.experiments_idem_check('start', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  select * into e from public.growth_experiments where id = v_id for update;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.status <> 'planned' then raise exception 'experiments:bad_transition' using errcode = 'P0001'; end if;
  -- The guard trigger validates the whole pre-registration, hashes and freezes the definition, and checks layer exclusivity.
  update public.growth_experiments set preregistered_at = now(), status = 'running', started_at = now(), updated_at = now() where id = v_id returning * into e;
  return public.experiments_idem_store('start', p_key, v_hash, jsonb_build_object('experimentId', v_id, 'status', e.status, 'startedAt', e.started_at, 'definitionHash', e.definition_hash));
end $$;

create or replace function public.experiments_api_stop(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid := (public.experiments_need(p, 'experiment_id'))::uuid; e public.growth_experiments; v_kind text := coalesce(p->>'kind', 'manual');
begin
  v_prev := public.experiments_idem_check('stop', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  if v_kind not in ('manual', 'guardrail', 'srm', 'data_integrity', 'harm') then raise exception 'experiments:bad_stop_kind' using errcode = 'P0001'; end if;
  select * into e from public.growth_experiments where id = v_id for update;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.status not in ('planned', 'running') then raise exception 'experiments:bad_transition' using errcode = 'P0001'; end if;
  update public.growth_experiments set status = 'stopped', ended_at = now(), stop_kind = v_kind, stop_reason = left(public.experiments_need(p, 'reason'), 2000), updated_at = now() where id = v_id;
  return public.experiments_idem_store('stop', p_key, v_hash, jsonb_build_object('experimentId', v_id, 'status', 'stopped', 'stopKind', v_kind));
end $$;

-- ───────────────────────── reads used by the service layer ─────────────────────────
create or replace function public.experiments_api_get(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e public.growth_experiments;
begin
  select * into e from public.growth_experiments
   where (p ? 'experiment_id' and id = (p->>'experiment_id')::uuid) or (p ? 'exp_key' and exp_key = p->>'exp_key') limit 1;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', e.id, 'key', e.exp_key, 'status', e.status, 'startedAt', e.started_at, 'endedAt', e.ended_at, 'preregisteredAt', e.preregistered_at,
    'definition', e.definition, 'definitionHash', e.definition_hash,
    'previousInformationFraction', coalesce((select max(information_fraction) from public.experiment_analyses a where a.experiment_id = e.id and a.is_interim), 0),
    'latestAnalysis', (select jsonb_build_object('id', a.id, 'recommendation', a.recommendation, 'counts', a.counts, 'asOf', a.as_of)
                       from public.experiment_analyses a where a.experiment_id = e.id order by a.taken_at desc limit 1));
end $$;

-- One stored analysis snapshot (the full AnalysisResult is kept in `result`), used when recording a decision.
create or replace function public.experiments_api_get_analysis(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.experiment_analyses;
begin
  select * into a from public.experiment_analyses where id = (public.experiments_need(p, 'analysis_id'))::uuid and experiment_id = (public.experiments_need(p, 'experiment_id'))::uuid;
  if not found then raise exception 'experiments:analysis_not_found' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', a.id, 'experimentId', a.experiment_id, 'asOf', a.as_of, 'recommendation', a.recommendation, 'blocking', a.blocking, 'isInterim', a.is_interim,
    'informationFraction', a.information_fraction, 'winner', a.winner, 'reasonCodes', to_jsonb(a.reason_codes), 'reasons', a.reasons, 'counts', a.counts, 'result', a.result);
end $$;

-- Minimal config the SSR assignment needs: nothing about guardrails, hypotheses or metrics.
create or replace function public.experiments_api_running_config(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('experiments', coalesce(jsonb_agg(jsonb_build_object(
      'key', e.exp_key, 'status', e.status, 'salt', e.salt, 'unit', e.unit, 'surface', e.surface,
      'layer', jsonb_build_object('key', e.layer_key, 'start', e.layer_start, 'end', e.layer_end),
      'variants', (select jsonb_agg(jsonb_build_object('key', v->>'key', 'weight', (v->>'weight')::int, 'isControl', coalesce((v->>'isControl')::boolean, false)) order by ord)
                   from jsonb_array_elements(e.variants) with ordinality as t(v, ord)),
      'population', e.population) order by e.exp_key), '[]'::jsonb))
  from public.growth_experiments e where e.status = 'running' and e.preregistered_at is not null
$$;

-- ───────────────────────── exposure and metric events ─────────────────────────
create or replace function public.experiments_api_log_exposure(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.growth_experiments; v_hash text := public.experiments_need(p, 'subject_hash'); v_var text := public.experiments_need(p, 'variant'); v_id uuid;
begin
  select * into e from public.growth_experiments where exp_key = public.experiments_need(p, 'exp_key');
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.status <> 'running' then return jsonb_build_object('logged', false, 'reason', 'not_running'); end if;
  if not exists (select 1 from jsonb_array_elements(e.variants) v where v->>'key' = v_var) then raise exception 'experiments:unknown_variant' using errcode = 'P0001'; end if;
  insert into public.experiment_exposures (experiment_id, subject_hash, variant) values (e.id, v_hash, v_var) on conflict (experiment_id, subject_hash) do nothing returning id into v_id;
  return jsonb_build_object('logged', v_id is not null, 'reason', case when v_id is null then 'already_exposed' else 'logged' end);
end $$;

create or replace function public.experiments_api_record_metric(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.growth_experiments; v_hash text := public.experiments_need(p, 'subject_hash'); v_metric text := public.experiments_need(p, 'metric'); v_id uuid;
begin
  select * into e from public.growth_experiments where exp_key = public.experiments_need(p, 'exp_key');
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.status <> 'running' then return jsonb_build_object('recorded', false, 'reason', 'not_running'); end if;
  if not (v_metric = e.primary_metric
          or exists (select 1 from jsonb_array_elements(e.secondary_metrics) m where m->>'key' = v_metric)
          or exists (select 1 from jsonb_array_elements(e.guardrails) g where g->>'metric' = v_metric)) then
    raise exception 'experiments:undeclared_metric' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.experiment_exposures x where x.experiment_id = e.id and x.subject_hash = v_hash) then
    return jsonb_build_object('recorded', false, 'reason', 'not_exposed');
  end if;
  insert into public.experiment_metric_events (experiment_id, subject_hash, metric) values (e.id, v_hash, v_metric)
  on conflict (experiment_id, subject_hash, metric) do nothing returning id into v_id;
  return jsonb_build_object('recorded', v_id is not null, 'reason', case when v_id is null then 'already_recorded' else 'recorded' end);
end $$;

-- Per-variant exposed units and per-metric converted units (distinct subjects, only ever exposed subjects).
create or replace function public.experiments_api_counts(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e public.growth_experiments; v_out jsonb := '{}'::jsonb; v jsonb; m text; v_metrics jsonb := '{}'::jsonb; v_n int; metrics text[];
begin
  select * into e from public.growth_experiments where id = (public.experiments_need(p, 'experiment_id'))::uuid;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  metrics := array(select distinct x from (
      select e.primary_metric as x
      union select m2->>'key' from jsonb_array_elements(e.secondary_metrics) m2
      union select g->>'metric' from jsonb_array_elements(e.guardrails) g) s where x is not null);
  for v in select * from jsonb_array_elements(e.variants) loop
    v_metrics := '{}'::jsonb;
    foreach m in array metrics loop
      select count(*) into v_n from public.experiment_metric_events ev
        join public.experiment_exposures ex on ex.experiment_id = ev.experiment_id and ex.subject_hash = ev.subject_hash
       where ev.experiment_id = e.id and ev.metric = m and ex.variant = v->>'key' and ev.occurred_at >= ex.first_exposed_at;
      v_metrics := v_metrics || jsonb_build_object(m, v_n);
    end loop;
    select count(*) into v_n from public.experiment_exposures where experiment_id = e.id and variant = v->>'key';
    v_out := v_out || jsonb_build_object(v->>'key', jsonb_build_object('exposed', v_n, 'metrics', v_metrics));
  end loop;
  return jsonb_build_object('experimentId', e.id, 'status', e.status, 'startedAt', e.started_at, 'definitionHash', e.definition_hash, 'variants', v_out);
end $$;

-- ───────────────────────── analysis snapshot ─────────────────────────
create or replace function public.experiments_api_save_analysis(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hash text := md5(p::text); v_prev jsonb; e public.growth_experiments; v_id uuid := (public.experiments_need(p, 'experiment_id'))::uuid; v_rec text := public.experiments_need(p, 'recommendation');
  v_blocking boolean := coalesce((p->>'blocking')::boolean, false); v_win text := nullif(p->>'winner', ''); v_stop text := nullif(p->'stop'->>'kind', ''); v_an uuid;
  v_asof timestamptz := (public.experiments_need(p, 'as_of'))::timestamptz; v jsonb; live_n int; live_x int; k text; v_stopped boolean := false;
begin
  v_prev := public.experiments_idem_check('save_analysis', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  select * into e from public.growth_experiments where id = v_id for update;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.preregistered_at is null or e.status = 'planned' then raise exception 'experiments:not_started' using errcode = 'P0001'; end if;
  if p->>'definition_hash' is distinct from e.definition_hash then raise exception 'experiments:definition_changed' using errcode = 'P0001'; end if;
  -- The snapshot can never claim more units than were really observed (counts only grow).
  for v in select * from jsonb_array_elements(e.variants) loop
    k := v->>'key';
    select count(*) into live_n from public.experiment_exposures where experiment_id = e.id and variant = k;
    select count(*) into live_x from public.experiment_metric_events ev join public.experiment_exposures ex on ex.experiment_id = ev.experiment_id and ex.subject_hash = ev.subject_hash
      where ev.experiment_id = e.id and ev.metric = e.primary_metric and ex.variant = k;
    if coalesce((p->'counts'->k->>'exposed')::int, 0) > live_n or coalesce((p->'counts'->k->>'converted')::int, 0) > live_x then
      raise exception 'experiments:counts_exceed_observed' using errcode = 'P0001';
    end if;
  end loop;
  if v_rec = 'ship' then
    if v_blocking or v_win is null or not exists (select 1 from jsonb_array_elements(e.variants) x where x->>'key' = v_win and not coalesce((x->>'isControl')::boolean, false)) then
      raise exception 'experiments:ship_needs_winner' using errcode = 'P0001';
    end if;
    if (v_asof - e.started_at) < make_interval(days => e.min_duration_days) then raise exception 'experiments:ship_below_minimum' using errcode = 'P0001'; end if;
    for v in select * from jsonb_array_elements(e.variants) loop
      if coalesce((p->'counts'->(v->>'key')->>'exposed')::int, 0) < e.min_sample then raise exception 'experiments:ship_below_minimum' using errcode = 'P0001'; end if;
    end loop;
  end if;
  insert into public.experiment_analyses (experiment_id, as_of, definition_hash, recommendation, blocking, is_interim, information_fraction, winner, reason_codes, reasons, counts, result)
  values (e.id, v_asof, e.definition_hash, v_rec, v_blocking, coalesce((p->>'is_interim')::boolean, false), least(greatest(coalesce((p->>'information_fraction')::numeric, 0), 0), 1), v_win,
          array(select jsonb_array_elements_text(coalesce(p->'reason_codes', '[]'::jsonb))), coalesce(p->'reasons', '[]'::jsonb), p->'counts', coalesce(p->'result', '{}'::jsonb))
  returning id into v_an;
  if v_stop is not null and e.status = 'running' then
    if v_stop not in ('guardrail', 'srm', 'data_integrity') then raise exception 'experiments:bad_stop_kind' using errcode = 'P0001'; end if;
    update public.growth_experiments set status = 'stopped', ended_at = now(), stop_kind = v_stop, stop_reason = left(coalesce(p->'reasons'->>0, v_stop), 2000), updated_at = now() where id = e.id;
    v_stopped := true;
  end if;
  return public.experiments_idem_store('save_analysis', p_key, v_hash, jsonb_build_object('analysisId', v_an, 'stopped', v_stopped));
end $$;

-- ───────────────────────── decision (+ learning artifact, outcomes, decision-log mirror) ─────────────────────────
create or replace function public.experiments_api_record_decision(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hash text := md5(p::text); v_prev jsonb; e public.growth_experiments; a public.experiment_analyses; l jsonb := p->'learning';
  v_dec text := public.experiments_need(p, 'decision'); v_reason text := nullif(btrim(coalesce(p->>'override_reason', '')), ''); v_out text; v_id uuid; v_growth uuid; v_learn uuid;
  o text; v jsonb; v_res text; v_n int; v_rate numeric; v_obs_ok int;
begin
  v_prev := public.experiments_idem_check('record_decision', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  if v_dec not in ('ship', 'stop', 'extend', 'inconclusive') then raise exception 'experiments:bad_decision' using errcode = 'P0001'; end if;
  select * into e from public.growth_experiments where id = (public.experiments_need(p, 'experiment_id'))::uuid for update;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  select * into a from public.experiment_analyses where id = (public.experiments_need(p, 'analysis_id'))::uuid and experiment_id = e.id;
  if not found then raise exception 'experiments:analysis_not_found' using errcode = 'P0001'; end if;
  -- Hard rules, identical to src/domain/experiments/learning.ts validateDecision.
  if v_dec = 'ship' and a.recommendation <> 'ship' then raise exception 'experiments:ship_not_supported' using errcode = 'P0001'; end if;
  if a.blocking and v_dec <> 'stop' then raise exception 'experiments:blocking_requires_stop' using errcode = 'P0001'; end if;
  if v_dec <> a.recommendation and v_dec <> 'ship' and not (a.blocking and v_dec = 'stop') and (v_reason is null or length(v_reason) < 20) then
    raise exception 'experiments:override_reason_required' using errcode = 'P0001';
  end if;
  if l is null or jsonb_typeof(l) <> 'object' then raise exception 'experiments:missing_learning' using errcode = 'P0001'; end if;
  if (l->>'kind') = 'adopt_variant' and v_dec <> 'ship' then raise exception 'experiments:learning_mismatch' using errcode = 'P0001'; end if;
  if coalesce((l->>'conclusive')::boolean, false) and (l->>'kind') not in ('adopt_variant', 'keep_control') then raise exception 'experiments:learning_mismatch' using errcode = 'P0001'; end if;

  v_out := case when v_dec = 'ship' then 'supported'
                when v_dec = 'stop' and a.recommendation = 'stop' and not a.blocking and ('significant_harm' = any (a.reason_codes) or 'interim_harm' = any (a.reason_codes)) then 'refuted'
                else 'inconclusive' end;
  if coalesce((l->>'conclusive')::boolean, false) and v_out = 'inconclusive' then raise exception 'experiments:learning_mismatch' using errcode = 'P0001'; end if;

  -- Cited observations must exist.
  if jsonb_typeof(coalesce(p->'observation_ids', '[]'::jsonb)) <> 'array' then raise exception 'experiments:bad_observation_ids' using errcode = 'P0001'; end if;
  select count(*) into v_obs_ok from public.growth_demand_observations where id in (select (jsonb_array_elements_text(coalesce(p->'observation_ids', '[]'::jsonb)))::uuid);
  if v_obs_ok <> (select count(distinct x) from jsonb_array_elements_text(coalesce(p->'observation_ids', '[]'::jsonb)) x) then raise exception 'experiments:foreign_observation' using errcode = 'P0001'; end if;

  -- Mirror into the M18 decision log when observations are cited (that log requires evidence ids).
  if v_obs_ok > 0 then
    insert into public.growth_decisions (kind, subject_type, subject_id, summary, rationale, outcome, decided_by)
    values ('experiment', 'experiment', e.id::text, left(coalesce(l->>'statement', v_dec), 500), left(array_to_string(array(select jsonb_array_elements_text(a.reasons)), ' '), 4000),
            jsonb_build_object('experimentKey', e.exp_key, 'decision', v_dec, 'analysisId', a.id, 'hypothesisOutcome', v_out), left(coalesce(nullif(p->>'decided_by', ''), 'operator'), 120))
    returning id into v_growth;
    for o in select distinct jsonb_array_elements_text(p->'observation_ids') loop
      insert into public.growth_decision_evidence (decision_id, observation_id, note) values (v_growth, o::uuid, 'cited by experiment ' || e.exp_key) on conflict do nothing;
    end loop;
  end if;

  insert into public.experiment_decisions (experiment_id, analysis_id, decision, override_reason, hypothesis_outcome, growth_decision_id, decided_by)
  values (e.id, a.id, v_dec, v_reason, v_out, v_growth, left(coalesce(nullif(p->>'decided_by', ''), 'operator'), 120))
  on conflict (analysis_id, decision) do nothing returning id into v_id;
  if v_id is null then raise exception 'experiments:decision_already_recorded' using errcode = 'P0001'; end if;

  for o in select distinct jsonb_array_elements_text(coalesce(p->'observation_ids', '[]'::jsonb)) loop
    insert into public.experiment_decision_observations (decision_id, observation_id) values (v_id, o::uuid) on conflict do nothing;
  end loop;

  insert into public.experiment_learnings (experiment_id, decision_id, area, surface, kind, statement, conclusive, hypothesis_outcome, winner, effect, demand_object_id)
  values (e.id, v_id, nullif(l->>'area', ''), left(coalesce(l->>'surface', e.surface), 80), l->>'kind', left(l->>'statement', 4000), coalesce((l->>'conclusive')::boolean, false), v_out,
          case when v_dec = 'ship' then a.winner else null end, l->'effect', (select h.demand_object_id from public.growth_hypotheses h where h.id = e.hypothesis_id))
  returning id into v_learn;

  if v_dec <> 'extend' then
    update public.growth_hypotheses set status = v_out, updated_at = now() where id = e.hypothesis_id;
    if e.status = 'running' then
      update public.growth_experiments set status = case when v_dec = 'stop' then 'stopped' else 'completed' end, ended_at = now(),
             stop_kind = case when v_dec = 'stop' then (case when v_out = 'refuted' then 'harm' else 'manual' end) else 'completed' end,
             stop_reason = case when v_dec = 'stop' then left(coalesce(v_reason, a.reasons->>0, 'stopped'), 2000) else null end, updated_at = now() where id = e.id;
    end if;
    -- Per-variant outcomes into the M18 outcomes table (its own rule: supports/refutes only at or above min_sample).
    for v in select * from jsonb_array_elements(e.variants) loop
      v_n := coalesce((a.counts->(v->>'key')->>'exposed')::int, 0);
      v_rate := case when v_n > 0 then coalesce((a.counts->(v->>'key')->>'converted')::numeric, 0) / v_n else 0 end;
      v_res := case when v_n < e.min_sample then 'inconclusive'
                    when v_out = 'supported' and v->>'key' = a.winner then 'supports'
                    when v_out = 'refuted' and not coalesce((v->>'isControl')::boolean, false) then 'refutes'
                    else 'inconclusive' end;
      insert into public.growth_experiment_outcomes (experiment_id, variant, metric, sample_size, metric_value, observed_on, result)
      values (e.id, v->>'key', e.primary_metric, v_n, v_rate, current_date, v_res) on conflict (experiment_id, variant, metric, observed_on) do nothing;
    end loop;
  end if;
  return public.experiments_idem_store('record_decision', p_key, v_hash,
    jsonb_build_object('decisionId', v_id, 'learningId', v_learn, 'hypothesisOutcome', v_out, 'growthDecisionId', v_growth, 'observationsCited', v_obs_ok));
end $$;

-- Retention: raw rows of experiments finished more than 395 days ago (snapshots keep the counts).
create or replace function public.experiments_api_purge(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ev int; v_ex int;
begin
  with old_exp as (select id from public.growth_experiments where status in ('stopped', 'completed') and ended_at < now() - interval '395 days')
  delete from public.experiment_metric_events where experiment_id in (select id from old_exp);
  get diagnostics v_ev = row_count;
  with old_exp as (select id from public.growth_experiments where status in ('stopped', 'completed') and ended_at < now() - interval '395 days')
  delete from public.experiment_exposures where experiment_id in (select id from old_exp);
  get diagnostics v_ex = row_count;
  return jsonb_build_object('metricEventsDeleted', v_ev, 'exposuresDeleted', v_ex);
end $$;

create or replace function public.experiments_api_audit(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  insert into public.experiment_audit_log (verb, idem_key, outcome, http_status, request_hash, detail)
  values (left(public.experiments_need(p, 'verb'), 80), left(p->>'idem_key', 128), public.experiments_need(p, 'outcome'), (p->>'http_status')::int, left(p->>'request_hash', 64), coalesce(p->'detail', '{}'::jsonb))
  returning id into v_id;
  return jsonb_build_object('auditId', v_id);
end $$;

create or replace function public.experiments_api_rate_count(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('count', count(*)) from public.experiment_audit_log
  where at > now() - make_interval(secs => least(greatest(coalesce((p->>'window_seconds')::int, 60), 1), 3600))
$$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000037', '0083_experiments_api') on conflict do nothing;
commit;

-- ===== 0084_experiments_read_models =====
begin;
-- M28: read models (admin listing, "what we learned") and the ownership / grant boundary for every experiments function.
--
-- Rollback: drop functions experiments_api_list and experiments_api_learned; the ownership block is idempotent and harmless to leave.

-- Admin listing: experiments with hypothesis, guardrails, latest analysis, outcomes and decisions. Read-only.
create or replace function public.experiments_api_list(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('experiments', coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb))
  from (
    select e.created_at, jsonb_build_object(
      'id', e.id, 'key', e.exp_key, 'name', e.name, 'status', e.status, 'surface', e.surface,
      'area', (select s.area from public.experiment_surfaces s where s.surface_key = lower(e.surface)),
      'unit', e.unit, 'layer', jsonb_build_object('key', e.layer_key, 'start', e.layer_start, 'end', e.layer_end),
      'hypothesis', (select jsonb_build_object('statement', h.statement, 'status', h.status, 'prediction', e.prediction, 'demandObjectId', h.demand_object_id) from public.growth_hypotheses h where h.id = e.hypothesis_id),
      'primaryMetric', e.primary_metric, 'secondaryMetrics', e.secondary_metrics, 'guardrails', e.guardrails,
      'variants', (select jsonb_agg(jsonb_build_object('key', v->>'key', 'label', v->>'label', 'weight', (v->>'weight')::int, 'isControl', coalesce((v->>'isControl')::boolean, false))) from jsonb_array_elements(e.variants) v where jsonb_typeof(v) = 'object'),
      'sample', jsonb_build_object('minPerVariant', e.min_sample, 'plannedPerVariant', e.planned_sample, 'minDurationDays', e.min_duration_days, 'maxDurationDays', e.max_duration_days),
      'alpha', jsonb_build_object('level', e.alpha_level, 'spending', e.alpha_spending, 'maxLooks', e.max_looks),
      'preregisteredAt', e.preregistered_at, 'startedAt', e.started_at, 'endedAt', e.ended_at, 'stopKind', e.stop_kind, 'stopReason', e.stop_reason,
      'latestAnalysis', (select jsonb_build_object('id', a.id, 'asOf', a.as_of, 'recommendation', a.recommendation, 'blocking', a.blocking, 'isInterim', a.is_interim,
                          'informationFraction', a.information_fraction, 'winner', a.winner, 'reasons', a.reasons, 'counts', a.counts, 'result', a.result)
                         from public.experiment_analyses a where a.experiment_id = e.id order by a.taken_at desc limit 1),
      'outcomes', (select coalesce(jsonb_agg(jsonb_build_object('variant', o.variant, 'metric', o.metric, 'sampleSize', o.sample_size, 'value', o.metric_value, 'observedOn', o.observed_on, 'result', o.result) order by o.observed_on, o.variant), '[]'::jsonb)
                   from public.growth_experiment_outcomes o where o.experiment_id = e.id),
      'decisions', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'decision', d.decision, 'decidedAt', d.decided_at, 'decidedBy', d.decided_by, 'hypothesisOutcome', d.hypothesis_outcome,
                          'overrideReason', d.override_reason, 'growthDecisionId', d.growth_decision_id,
                          'observationIds', (select coalesce(jsonb_agg(x2.observation_id), '[]'::jsonb) from public.experiment_decision_observations x2 where x2.decision_id = d.id)) order by d.decided_at), '[]'::jsonb)
                    from public.experiment_decisions d where d.experiment_id = e.id),
      'exposed', (select count(*) from public.experiment_exposures ex where ex.experiment_id = e.id)
    ) as j
    from public.growth_experiments e
    where (p->>'status' is null or e.status = p->>'status')
    order by e.created_at desc
    limit least(greatest(coalesce((p->>'limit')::int, 100), 1), 200)
  ) x
$$;

-- "What we learned": the rows the TypeScript read model groups for growth demand, the authority planner and product prioritisation.
create or replace function public.experiments_api_learned(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('learnings', coalesce(jsonb_agg(jsonb_build_object(
      'experimentKey', e.exp_key, 'area', l.area, 'surface', l.surface, 'kind', l.kind, 'statement', l.statement, 'conclusive', l.conclusive,
      'hypothesisOutcome', l.hypothesis_outcome, 'demandObjectId', l.demand_object_id, 'decisionId', l.decision_id, 'decidedAt', d.decided_at) order by d.decided_at desc), '[]'::jsonb))
  from public.experiment_learnings l
  join public.experiment_decisions d on d.id = l.decision_id
  join public.growth_experiments e on e.id = l.experiment_id
  where (p->>'area' is null or l.area = p->>'area')
$$;

-- ───────────────────────── ownership and grants: the safety boundary ─────────────────────────
grant create on schema public to experiments_owner;  -- only for the ALTER ... OWNER below; revoked at the end
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'experiments\_api\_%' or p.proname in ('experiments_need', 'experiments_idem_check', 'experiments_idem_store')) loop
    execute format('alter function %s owner to experiments_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke create on schema public from experiments_owner;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000038', '0084_experiments_read_models') on conflict do nothing;
commit;

-- ===== 0085_discovery_indexnow_submissions =====
begin;
-- 0085_discovery_indexnow_submissions: idempotency ledger for IndexNow submissions (M11/M26). Additive.
--
-- One row per canonical public URL: the content hash that was last SUCCESSFULLY submitted. The submit helper
-- (src/lib/discovery/indexnow.ts) writes a row only after IndexNow answers 200/202, and submits a URL only when its
-- current hash differs, so reruns and retries never duplicate a notification and only meaningful changes are sent.
-- The table holds public URLs and hashes only: no user data.
--
-- Access: server only (service role). RLS is enabled with no policies, so anon and authenticated clients can neither read
-- nor write it.
--
-- Rollback: drop table public.discovery_indexnow_submissions;

create table if not exists public.discovery_indexnow_submissions (
  url text primary key check (char_length(url) between 8 and 2048 and url ~ '^https?://'),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{32}$'),
  submitted_at timestamptz not null default now()
);

create index if not exists discovery_indexnow_submissions_submitted_at_idx on public.discovery_indexnow_submissions (submitted_at desc);

alter table public.discovery_indexnow_submissions enable row level security;
revoke all on public.discovery_indexnow_submissions from anon, authenticated;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000039', '0085_discovery_indexnow_submissions') on conflict do nothing;
commit;

-- ===== 0090_cron_growth_and_indexnow =====
begin;
-- 0090_cron_growth_and_indexnow: schedules for jobs added by the growth and discovery workstreams. Additive.
-- All run from the database (pg_cron + private.call_collector); none depends on GitHub Actions.
-- Rollback: select cron.unschedule('growth-sense'); select cron.unschedule('growth-score'); select cron.unschedule('growth-purge'); select cron.unschedule('indexnow-submit');
select cron.schedule('growth-sense', '40 3 * * *', $$select private.call_collector('growth/sense')$$);
select cron.schedule('growth-score', '55 3 * * *', $$select private.call_collector('growth/score')$$);
select cron.schedule('growth-purge', '15 5 * * *', $$select private.call_collector('growth/purge')$$);
select cron.schedule('indexnow-submit', '20 */6 * * *', $$select private.call_collector('indexnow')$$);

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000040', '0090_cron_growth_and_indexnow') on conflict do nothing;
commit;

-- ===== 0091_cron_partners_experiments =====
begin;
-- 0091_cron_partners_experiments: schedules for partner evaluation and experiment guardrails. Additive; database-scheduled (no GitHub Actions).
-- Rollback: select cron.unschedule('partners-evaluate'); select cron.unschedule('experiments-sweep'); select cron.unschedule('experiments-purge');
select cron.schedule('partners-evaluate', '25 * * * *', $$select private.call_collector('partners/evaluate')$$);
select cron.schedule('experiments-sweep', '10 * * * *', $$select private.call_collector('experiments/sweep')$$);
select cron.schedule('experiments-purge', '25 5 * * *', $$select private.call_collector('experiments/purge')$$);

-- Career-linked opportunity ingestion (no-op until a verified career source is configured; see docs/LAUNCH.md).
-- Rollback: select cron.unschedule('career-ingest');
select cron.schedule('career-ingest', '50 4 * * *', $$select private.call_collector('career-ingest')$$);

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000041', '0091_cron_partners_experiments') on conflict do nothing;
commit;

