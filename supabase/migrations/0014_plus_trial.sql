-- 7-day Plus trial, once per account. The server decides; the app only asks.
alter table public.profiles add column if not exists trial_used_at timestamptz;

create or replace function public.start_plus_trial() returns json
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_until timestamptz := now() + interval '7 days';
begin
  if v_me is null then return json_build_object('ok', false, 'reason', 'signed-out'); end if;
  if is_plus(v_me) then return json_build_object('ok', false, 'reason', 'already-plus'); end if;
  if exists (select 1 from profiles where id = v_me and trial_used_at is not null) then return json_build_object('ok', false, 'reason', 'used'); end if;
  insert into profiles (id, plan, plus_until, plus_source, trial_used_at) values (v_me, 'plus', v_until, 'trial', now())
  on conflict (id) do update set plan = 'plus', plus_until = v_until, plus_source = 'trial', trial_used_at = now();
  return json_build_object('ok', true, 'until', v_until);
end $$;
revoke all on function public.start_plus_trial() from public, anon;
grant execute on function public.start_plus_trial() to authenticated;

create or replace function public.my_plan() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('plus', is_plus(auth.uid()), 'plusUntil', plus_until, 'source', plus_source, 'trialUsed', trial_used_at is not null)
  from profiles where id = auth.uid();
$$;
