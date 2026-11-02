-- Keep automatic mission progress visible (1/3, 2/3, ...), then verify and unlock the next mission at threshold.
create or replace function public.ambassador_sync_auto_missions(p_ambassador uuid)
returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_qau integer:=0;
  v_signups integer:=0;
  v_changed integer:=0;
  r record;
  v_actual numeric;
begin
  select count(*)::int,
         count(*) filter(where status='activated')::int
  into v_signups,v_qau
  from public.referral_attributions
  where ambassador_id=p_ambassador and status in ('pending','activated');

  loop
    select m.id,m.target_value,t.metadata,t.mission_key
      into r
    from public.ambassador_missions m
    join public.ambassador_mission_templates t on t.id=m.template_id
    where m.ambassador_id=p_ambassador
      and m.status in ('assigned','in_progress')
      and t.metadata->>'auto_metric' in ('qualified_activations','qualified_signups')
    order by (t.metadata->>'sequence')::int
    limit 1;

    exit when not found;
    v_actual := case r.metadata->>'auto_metric'
      when 'qualified_activations' then v_qau
      when 'qualified_signups' then v_signups
      else 0 end;

    update public.ambassador_missions
    set actual_value=v_actual,
        status=case when status='assigned' and v_actual>0 and v_actual<target_value then 'in_progress' else status end
    where id=r.id;

    exit when v_actual < r.target_value;

    update public.ambassador_missions
    set status='verified',actual_value=v_actual,completed_at=now(),
        evidence=coalesce(evidence,'{}'::jsonb) || jsonb_build_object(
          'verification','system','metric',r.metadata->>'auto_metric','verifiedAt',now())
    where id=r.id;
    v_changed:=v_changed+1;
  end loop;

  return jsonb_build_object('verified',v_changed,'qualifiedActivations',v_qau,'qualifiedSignups',v_signups);
end $$;

revoke all on function public.ambassador_sync_auto_missions(uuid) from public,anon,authenticated;
grant execute on function public.ambassador_sync_auto_missions(uuid) to service_role;
