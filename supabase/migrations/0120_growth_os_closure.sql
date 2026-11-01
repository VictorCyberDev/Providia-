-- Growth OS closure hardening.
-- Safe, additive indexes for foreign-key joins used by admin/growth paths.
create index if not exists creators_prospect_id_idx on public.creators (prospect_id);
create index if not exists creators_user_id_idx on public.creators (user_id);
create index if not exists growth_prospects_run_id_idx on public.growth_prospects (run_id);
create index if not exists plus_surface_events_user_id_idx on public.plus_surface_events (user_id);
create index if not exists sponsor_deals_org_id_idx on public.sponsor_deals (org_id);
create index if not exists sponsor_orgs_prospect_id_idx on public.sponsor_orgs (prospect_id);

-- These functions use built-in operators/functions only. Pin search_path so an
-- attacker cannot shadow an unqualified function/operator through a mutable path.
alter function public.growth_k_min() set search_path = pg_catalog;
alter function public.k_cell(integer, integer) set search_path = pg_catalog;
alter function public.lead_dossiers_immutable() set search_path = pg_catalog;
alter function public.referral_payload_keys_ok(jsonb) set search_path = pg_catalog;
alter function public.widget_origins_ok(text[]) set search_path = pg_catalog;

-- Historical commissioning attempts returned provider errors but were recorded
-- as succeeded by the old wrapper. Reconcile truth once; new code marks any
-- non-zero error count failed automatically.
update public.job_runs
set status = 'failed'
where job = 'growth_intelligence'
  and status = 'succeeded'
  and errors > 0;
