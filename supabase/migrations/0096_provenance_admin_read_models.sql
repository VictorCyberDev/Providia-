-- 0096_provenance_admin_read_models (M12 UI and trust layer): aggregate read models for the editors' source console.
-- Additive: two views, nothing else. Both are security_invoker, so they read only what the calling role may already read,
-- and both are revoked from every client role: only the service role (the admin API, after its admin check) can select.
--
--   provenance_source_overview       one row: sources by status and health, never-checked, oldest check, recheck queue depth,
--                                    open fact flags, correction queue. Lets the console show totals without paging whole tables.
--   provenance_stale_verification    live cycles that are strictly verified but whose active sources were last checked more
--                                    than 30 days ago (or never). A prompt for editors to re-verify; it changes nothing.
--
-- "Due for recheck" here is the console's definition (an active source of a live cycle not checked in the last 24 hours, or never
-- checked). It describes the backlog; it is not the scheduler's own rule.
--
-- Rollback: drop view public.provenance_stale_verification; drop view public.provenance_source_overview;

create or replace view public.provenance_stale_verification with (security_invoker = true) as
select s.cycle_id,
       c.title,
       c.deadline,
       max(src.last_checked_at) as newest_check_at,
       case when max(src.last_checked_at) is null then null else (current_date - (max(src.last_checked_at))::date) end as days_since_check
  from public.opportunity_cycle_editorial_state s
  join public.opportunity_cycles c on c.id = s.cycle_id
  left join public.opportunity_sources src on src.cycle_id = s.cycle_id and src.status = 'active'
 where s.strict_verified and c.status = 'live'
 group by s.cycle_id, c.title, c.deadline
having max(src.last_checked_at) is null or max(src.last_checked_at) < now() - interval '30 days';

create or replace view public.provenance_source_overview with (security_invoker = true) as
select
  (select count(*) from public.opportunity_sources)                                              as sources_total,
  (select count(*) from public.opportunity_sources where status = 'active')                      as sources_active,
  (select count(*) from public.opportunity_sources where status = 'unavailable')                 as sources_unavailable,
  (select count(*) from public.opportunity_sources where status = 'redirected')                  as sources_redirected,
  (select count(*) from public.opportunity_sources where status = 'retired')                     as sources_retired,
  (select count(*) from public.source_health where health_state = 'healthy')                     as health_healthy,
  (select count(*) from public.source_health where health_state = 'degraded')                    as health_degraded,
  (select count(*) from public.source_health where health_state = 'unavailable')                 as health_unavailable,
  (select count(*) from public.source_health where health_state = 'restored')                    as health_restored,
  (select count(*) from public.source_health where health_state = 'redirected')                  as health_redirected,
  (select count(*) from public.source_health where health_state = 'replaced')                    as health_replaced,
  (select count(*) from public.source_health where health_state = 'expired')                     as health_expired,
  (select count(*) from public.opportunity_sources s
     where s.status = 'active' and not exists (select 1 from public.source_health h where h.source_id = s.id)) as active_without_health,
  (select count(*) from public.opportunity_sources where status = 'active' and last_checked_at is null) as never_checked,
  (select min(last_checked_at) from public.opportunity_sources where status = 'active')           as oldest_check_at,
  (select count(*) from public.opportunity_sources s join public.opportunity_cycles c on c.id = s.cycle_id
     where s.status = 'active' and c.status = 'live' and (s.last_checked_at is null or s.last_checked_at < now() - interval '24 hours')) as due_for_recheck,
  (select count(*) from public.source_fact_flags where flag_state = 'open')                      as open_flags,
  (select count(*) from public.source_corrections where state in ('submitted', 'under_review'))  as corrections_waiting,
  (select count(*) from public.source_corrections c
     where c.state = 'accepted' and c.cycle_id is not null
       and not exists (select 1 from public.source_audit_log a where a.subject_type = 'correction' and a.subject_id = c.id::text and a.action = 'applied')) as corrections_accepted_unapplied,
  (select count(*) from public.provenance_stale_verification)                                    as stale_verified_cycles,
  now()                                                                                          as generated_at;

revoke all on public.provenance_stale_verification, public.provenance_source_overview from public, anon, authenticated;
grant select on public.provenance_stale_verification, public.provenance_source_overview to service_role;
