-- AI requests per person per day (Groq's free plan is shared by everyone). The server route calls
-- ai_take() with the signed-in user's token before each request.
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  used int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
create policy "see my ai usage" on public.ai_usage for select using (auth.uid() = user_id);

create or replace function public.ai_take(p_limit int default 20) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_used int;
  v_cap int := least(greatest(coalesce(p_limit, 20), 1), 20);
begin
  if v_me is null then return json_build_object('ok', false, 'reason', 'signed-out'); end if;
  insert into ai_usage (user_id, day, used) values (v_me, (now() at time zone 'utc')::date, 1)
    on conflict (user_id, day) do update set used = ai_usage.used + 1
    where ai_usage.used < v_cap
    returning used into v_used;
  if v_used is null then return json_build_object('ok', false, 'reason', 'limit', 'limit', v_cap); end if;
  return json_build_object('ok', true, 'used', v_used, 'limit', v_cap);
end $$;
revoke all on function public.ai_take(int) from public, anon;
grant execute on function public.ai_take(int) to authenticated;
