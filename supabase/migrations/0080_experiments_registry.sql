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
