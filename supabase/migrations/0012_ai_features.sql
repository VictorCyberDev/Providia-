-- Free-plan monthly allowance for the AI coaching features (interview practice, statement check, CV polish).
-- Free: p_free_limit different items (sessions, statements, CVs) per feature per month; reusing the same item is free.
-- Plus: unlimited. The daily AI cap (ai_take) still applies to everyone.
create table if not exists public.ai_feature_uses (
  user_id uuid not null references auth.users on delete cascade,
  feature text not null check (feature in ('interview', 'statement-check', 'cv')),
  ref text not null,
  month date not null default date_trunc('month', now())::date,
  at timestamptz not null default now(),
  primary key (user_id, feature, ref, month)
);
alter table public.ai_feature_uses enable row level security;
create policy "see my feature uses" on public.ai_feature_uses for select using (auth.uid() = user_id);

create or replace function public.ai_take_feature(p_feature text, p_ref text, p_free_limit int default 1) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_month date := date_trunc('month', now())::date;
  v_used int;
  v_cap int := least(greatest(coalesce(p_free_limit, 1), 1), 1); -- callers can't raise it
begin
  if v_me is null then return json_build_object('ok', false, 'reason', 'signed-out'); end if;
  if p_feature not in ('interview', 'statement-check', 'cv') or coalesce(p_ref, '') = '' then return json_build_object('ok', false, 'reason', 'bad-request'); end if;
  if is_plus(v_me) then return json_build_object('ok', true, 'plus', true); end if;
  if exists (select 1 from ai_feature_uses where user_id = v_me and feature = p_feature and ref = left(p_ref, 80) and month = v_month) then
    return json_build_object('ok', true, 'used', (select count(*) from ai_feature_uses where user_id = v_me and feature = p_feature and month = v_month), 'limit', v_cap);
  end if;
  select count(*) into v_used from ai_feature_uses where user_id = v_me and feature = p_feature and month = v_month;
  if v_used >= v_cap then return json_build_object('ok', false, 'reason', 'free-feature', 'used', v_used, 'limit', v_cap); end if;
  insert into ai_feature_uses (user_id, feature, ref, month) values (v_me, p_feature, left(p_ref, 80), v_month);
  return json_build_object('ok', true, 'used', v_used + 1, 'limit', v_cap);
end $$;
revoke all on function public.ai_take_feature(text, text, int) from public, anon;
grant execute on function public.ai_take_feature(text, text, int) to authenticated;
