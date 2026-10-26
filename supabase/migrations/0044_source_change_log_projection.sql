-- 0044_source_change_log_projection (M12): one readable change log per cycle.
-- Additive: one view. It unions M3 change events (what changed in a fact) with source events (what happened to a source)
-- so a reviewer sees one timeline. The view is security_invoker and revoked from client roles: it reads only what the
-- calling role could already read, and no client role can read the underlying tables.
--
-- Rollback: drop view public.source_change_log;

create or replace view public.source_change_log with (security_invoker = true) as
  select 'fact_change'::text as entry_type,
         c.cycle_id,
         c.source_id,
         c.fact_key,
         c.change_type as detail_type,
         c.materiality,
         c.old_value,
         c.new_value,
         c.before_snapshot_id,
         c.after_snapshot_id as snapshot_id,
         c.detected_at as occurred_at,
         'cc-' || c.id::text as entry_id
    from public.opportunity_change_events c
  union all
  select 'source_event'::text,
         e.cycle_id,
         e.source_id,
         null::text,
         e.event_type,
         case when e.event_type in ('material_change','source_unavailable') then 'material' when e.event_type in ('redirected','replaced','expired','degraded') then 'minor' else 'none' end,
         null::jsonb,
         e.detail,
         null::bigint,
         e.snapshot_id,
         e.created_at,
         'se-' || e.id::text
    from public.source_events e;

revoke all on public.source_change_log from public, anon, authenticated;
grant select on public.source_change_log to service_role;
