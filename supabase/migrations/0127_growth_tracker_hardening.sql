-- Keep repository replay aligned with the production tracker contract and harden tracker-only tables.

alter table public.growth_goals enable row level security;
alter table public.growth_run_artifacts enable row level security;
alter table public.growth_daily_metrics enable row level security;

create or replace function public.growth_tracker_record_intervention(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_run uuid:=nullif(p->>'run_id','')::uuid;
  v_id uuid;
  v_snap jsonb;
begin
  if v_run is null or not exists(select 1 from public.growth_runs where id=v_run and status='running') then
    raise exception 'growth:invalid_run';
  end if;
  if length(btrim(coalesce(p->>'summary','')))<12 or length(btrim(coalesce(p->>'rationale','')))<20 then
    raise exception 'growth:insufficient_intervention';
  end if;
  v_snap:=public.growth_tracker_snapshot(v_run);
  insert into public.growth_decisions(run_id,kind,subject_type,subject_id,summary,rationale,outcome,no_evidence_reason,decided_by,decided_at)
  values(v_run,'other','other',(v_snap#>>'{goal,id}'),p->>'summary',p->>'rationale',coalesce(p->'outcome','{}'::jsonb),nullif(p->>'no_evidence_reason',''),'chatgpt-growth-tracker',now())
  returning id into v_id;
  update public.growth_daily_metrics
     set recommendation=p->>'summary', evidence=coalesce(p->'evidence','{}'::jsonb)
   where run_id=v_run and snapshot_date=current_date;
  perform public.growth_tracker_link_artifact(v_run,'optimizer','decision',v_id::text,null,'created','move 60-day goal trajectory',coalesce((p->>'predicted_signups')::numeric,0),coalesce((p->>'predicted_plus')::numeric,0),jsonb_build_object('summary',p->>'summary'));
  return jsonb_build_object('id',v_id,'snapshot',v_snap);
end $$;

revoke all on function public.growth_tracker_record_intervention(jsonb) from public;
grant execute on function public.growth_tracker_record_intervention(jsonb) to service_role;
