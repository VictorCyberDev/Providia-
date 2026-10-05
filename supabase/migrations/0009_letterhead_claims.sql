-- Free plan: official letterheads on up to 3 different letters a month (Plus: unlimited).
create table if not exists public.letterhead_claims (
  user_id uuid not null references auth.users on delete cascade,
  month text not null,
  letter_id text not null,
  letterhead_id text not null,
  at timestamptz not null default now(),
  primary key (user_id, month, letter_id)
);
alter table public.letterhead_claims enable row level security;
create policy "see my letterhead claims" on public.letterhead_claims for select using (auth.uid() = user_id);

create or replace function public.claim_letterhead(p_letter_id text, p_letterhead_id text, p_free_limit int default 3) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_month text := to_char(now() at time zone 'utc', 'YYYY-MM');
  v_n int;
  v_letter text := left(coalesce(p_letter_id, ''), 80);
  v_cap int := least(greatest(p_free_limit, 1), 3);
begin
  if v_me is null then return json_build_object('ok', false, 'reason', 'signed-out'); end if;
  if is_plus(v_me) then return json_build_object('ok', true, 'plus', true); end if;
  if v_letter = '' then return json_build_object('ok', false, 'reason', 'bad-request'); end if;
  if exists (select 1 from letterhead_claims where user_id = v_me and month = v_month and letter_id = v_letter) then
    update letterhead_claims set letterhead_id = left(p_letterhead_id, 80) where user_id = v_me and month = v_month and letter_id = v_letter;
    select count(*) into v_n from letterhead_claims where user_id = v_me and month = v_month;
    return json_build_object('ok', true, 'used', v_n, 'limit', v_cap);
  end if;
  select count(*) into v_n from letterhead_claims where user_id = v_me and month = v_month;
  if v_n >= v_cap then return json_build_object('ok', false, 'reason', 'free-letterheads', 'used', v_n, 'limit', v_cap); end if;
  insert into letterhead_claims (user_id, month, letter_id, letterhead_id) values (v_me, v_month, v_letter, left(p_letterhead_id, 80));
  return json_build_object('ok', true, 'used', v_n + 1, 'limit', v_cap);
end $$;
revoke all on function public.claim_letterhead(text, text, int) from public, anon;
grant execute on function public.claim_letterhead(text, text, int) to authenticated;

create or replace function public.my_letterhead_quota() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('plus', is_plus(auth.uid()), 'used', (select count(*) from letterhead_claims where user_id = auth.uid() and month = to_char(now() at time zone 'utc', 'YYYY-MM')), 'limit', 3);
$$;
revoke all on function public.my_letterhead_quota() from public, anon;
grant execute on function public.my_letterhead_quota() to authenticated;
