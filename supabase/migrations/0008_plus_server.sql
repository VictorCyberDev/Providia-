-- Plus enforced on the server: letterhead library served only to Plus (and admins), monthly free AI drafts.

-- Letterheads the team adds in /admin (the built-in library ships with the app server, not the browser).
create table if not exists public.letterheads_custom (
  id text primary key,
  record jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.letterheads_custom enable row level security;

-- Universities students asked for that aren't in the library yet.
create table if not exists public.letterhead_requests (
  name_key text primary key,
  name text not null,
  count int not null default 1,
  last_at timestamptz not null default now()
);
alter table public.letterhead_requests enable row level security;

create or replace function public.request_letterhead(p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := left(trim(p_name), 120);
begin
  if auth.uid() is null or length(n) < 3 then return; end if;
  insert into letterhead_requests (name_key, name) values (lower(n), n)
  on conflict (name_key) do update set count = letterhead_requests.count + 1, last_at = now();
end $$;
revoke all on function public.request_letterhead(text) from public, anon;
grant execute on function public.request_letterhead(text) to authenticated;

-- Free plan: a few AI statement drafts a month. Plus: unlimited (still within the daily AI limit).
create table if not exists public.ai_drafts (
  user_id uuid not null references auth.users on delete cascade,
  month text not null,
  used int not null default 0,
  primary key (user_id, month)
);
alter table public.ai_drafts enable row level security;
create policy "see my drafts" on public.ai_drafts for select using (auth.uid() = user_id);

create or replace function public.is_plus(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select plan = 'plus' and (plus_until is null or plus_until > now()) from profiles where id = p_user), false);
$$;
revoke all on function public.is_plus(uuid) from public, anon, authenticated;

create or replace function public.ai_take_draft(p_free_limit int default 3) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_month text := to_char(now() at time zone 'utc', 'YYYY-MM');
  v_used int;
begin
  if v_me is null then return json_build_object('ok', false, 'reason', 'signed-out'); end if;
  if is_plus(v_me) then return json_build_object('ok', true, 'plus', true); end if;
  insert into ai_drafts (user_id, month, used) values (v_me, v_month, 1)
    on conflict (user_id, month) do update set used = ai_drafts.used + 1 where ai_drafts.used < least(greatest(p_free_limit, 1), 3)
    returning used into v_used;
  if v_used is null then return json_build_object('ok', false, 'reason', 'free-limit'); end if;
  return json_build_object('ok', true, 'used', v_used);
end $$;
revoke all on function public.ai_take_draft(int) from public, anon;
grant execute on function public.ai_take_draft(int) to authenticated;

-- What the app shows: the plan straight from the server.
create or replace function public.my_plan() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('plus', is_plus(auth.uid()), 'plusUntil', plus_until, 'source', plus_source)
  from profiles where id = auth.uid();
$$;
revoke all on function public.my_plan() from public, anon;
grant execute on function public.my_plan() to authenticated;

-- Free: AI drafts for up to 5 different letters a month (redrafting the same letter is free). Plus: unlimited.
create table if not exists public.ai_letters (
  user_id uuid not null references auth.users on delete cascade,
  month text not null,
  letter_id text not null,
  at timestamptz not null default now(),
  primary key (user_id, month, letter_id)
);
alter table public.ai_letters enable row level security;
create policy "see my letters usage" on public.ai_letters for select using (auth.uid() = user_id);

create or replace function public.ai_take_letter(p_letter_id text, p_free_limit int default 5) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_month text := to_char(now() at time zone 'utc', 'YYYY-MM');
  v_n int;
  v_id text := left(coalesce(p_letter_id, ''), 80);
begin
  if v_me is null then return json_build_object('ok', false, 'reason', 'signed-out'); end if;
  if is_plus(v_me) then return json_build_object('ok', true, 'plus', true); end if;
  if v_id = '' then v_id := 'unknown'; end if;
  if exists (select 1 from ai_letters where user_id = v_me and month = v_month and letter_id = v_id) then
    return json_build_object('ok', true);
  end if;
  select count(*) into v_n from ai_letters where user_id = v_me and month = v_month;
  if v_n >= least(greatest(p_free_limit, 1), 5) then return json_build_object('ok', false, 'reason', 'free-letters'); end if;
  insert into ai_letters (user_id, month, letter_id) values (v_me, v_month, v_id) on conflict do nothing;
  return json_build_object('ok', true, 'used', v_n + 1);
end $$;
revoke all on function public.ai_take_letter(text, int) from public, anon;
grant execute on function public.ai_take_letter(text, int) to authenticated;
