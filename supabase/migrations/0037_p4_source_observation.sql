-- 0037_p4_source_observation: lets the server record a REAL source check as M3 evidence infrastructure.
-- Additive: one new service-role-only function, one cron schedule. No table or existing function is altered.
--
-- Why a function: opportunity_sources / opportunity_source_snapshots are writable by service_role, but source health
-- changes must go through private.m3_update_source_health (it invalidates strict verification when an evidence
-- source stops being active), and `private` is not reachable from PostgREST. This wrapper does the whole
-- observation atomically and applies one safety rule: a source is marked unavailable only after three consecutive
-- failed observations, so a single network blip cannot invalidate verified evidence.
--
-- It records observations only. It never writes fact evidence, never verifies a cycle and never edits a cycle fact.
--
-- Status: written, NOT applied to production in this change.
-- Rollback: drop function public.m3_observe_source(text,text,text,text,integer,boolean,jsonb,text);
--           select cron.unschedule('collector-recheck');

create or replace function public.m3_observe_source(
  p_cycle_id text,
  p_url text,
  p_normalized_url text,
  p_content_hash text,
  p_http_status integer,
  p_available boolean,
  p_structured jsonb default '{}'::jsonb,
  p_extractor_version text default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_source_id bigint;
  v_prev_hash text;
  v_snapshot_id bigint;
  v_recent_unavailable integer;
  v_now timestamptz := pg_catalog.now();
begin
  if p_url !~* '^https?://' or p_normalized_url !~* '^https?://' then
    raise exception 'Source URL must be http(s)';
  end if;
  if p_content_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'content hash must be sha256 hex';
  end if;
  perform 1 from public.opportunity_cycles where id = p_cycle_id;
  if not found then
    raise exception 'Unknown cycle %', p_cycle_id;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_cycle_id || '|' || p_normalized_url, 0));

  select id into v_source_id from public.opportunity_sources
   where cycle_id = p_cycle_id and normalized_url = p_normalized_url;
  if v_source_id is null then
    insert into public.opportunity_sources (cycle_id, url, normalized_url, source_type, tier, is_official)
    values (p_cycle_id, p_url, p_normalized_url, 'official_owner', 1, true)
    returning id into v_source_id;
  end if;

  select content_hash into v_prev_hash from public.opportunity_source_snapshots
   where source_id = v_source_id and available order by fetched_at desc, id desc limit 1;

  insert into public.opportunity_source_snapshots (source_id, content_hash, fetched_at, http_status, available, extractor_version, structured_payload)
  values (v_source_id, p_content_hash, v_now, p_http_status, p_available, p_extractor_version, coalesce(p_structured, '{}'::jsonb))
  returning id into v_snapshot_id;

  if p_available then
    perform private.m3_update_source_health(v_source_id, 'active', v_now, v_now);
  else
    select count(*) into v_recent_unavailable from (
      select available from public.opportunity_source_snapshots where source_id = v_source_id order by fetched_at desc, id desc limit 3
    ) last3 where not available;
    if v_recent_unavailable >= 3 then
      perform private.m3_update_source_health(v_source_id, 'unavailable', v_now, null);
    else
      update public.opportunity_sources set last_checked_at = v_now, updated_at = v_now where id = v_source_id;
    end if;
  end if;

  return jsonb_build_object(
    'sourceId', v_source_id,
    'snapshotId', v_snapshot_id,
    'changed', p_available and v_prev_hash is not null and v_prev_hash <> p_content_hash
  );
end;
$$;

revoke all on function public.m3_observe_source(text,text,text,text,integer,boolean,jsonb,text) from public, anon, authenticated;
grant execute on function public.m3_observe_source(text,text,text,text,integer,boolean,jsonb,text) to service_role;

-- Real re-checks, every 15 minutes, a small bounded batch each time (priority order is decided in the app).
select cron.schedule('collector-recheck', '*/15 * * * *', $$select private.call_collector('recheck')$$);
