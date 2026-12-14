-- Keep opportunity status aligned with application deadlines and expose closed
-- records only so their detail pages can explain that applications have ended.
create or replace function private.expire_collected_opportunities(p_today date default current_date)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_count integer := 0;
begin
  update public.collected_opportunities
     set status = 'expired',
         updated_at = pg_catalog.now()
   where status = 'live'
     and deadline is not null
     and deadline < coalesce(p_today, current_date);
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

revoke all on function private.expire_collected_opportunities(date) from public, anon, authenticated;

drop policy if exists "anyone reads live collected listings" on public.collected_opportunities;
drop policy if exists "public reads live and expired collected listings" on public.collected_opportunities;
create policy "public reads live and expired collected listings"
on public.collected_opportunities
for select
to public
using (status in ('live', 'expired'));

do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'providia-expire-opportunities') then
    perform cron.unschedule(jobid)
      from cron.job
     where jobname = 'providia-expire-opportunities';
  end if;
  perform cron.schedule(
    'providia-expire-opportunities',
    '5 0 * * *',
    'select private.expire_collected_opportunities();'
  );
end;
$schedule$;

-- Reconcile rows that were incorrectly left live after their deadline.
select private.expire_collected_opportunities(current_date);
