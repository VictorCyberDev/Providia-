-- Providia initial schema. Apply with the Supabase CLI or the MCP apply_migration tool.
-- Every table has row-level security (RLS). Users only ever see their own rows; public content
-- (published opportunities, letterheads) is readable by everyone; writes to public content go
-- through the service role (admin tools, daily ingestion).

create extension if not exists pgcrypto;

-- ───────────────────────── Profiles ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  country text not null default '',
  level text check (level in ('secondary','undergraduate','postgraduate')),
  course text default '',
  institution text default '',
  year_of_study text default '',
  cgpa numeric(4,2),
  cgpa_scale smallint check (cgpa_scale in (4,5,7,10)),
  interests text[] default '{}',
  referral_code text unique not null default lower(substr(encode(gen_random_bytes(6),'hex'),1,8)),
  referred_by uuid references public.profiles(id) on delete set null,
  plan text not null default 'free' check (plan in ('free','plus')),
  plus_until timestamptz,
  plus_source text check (plus_source in ('paid','referral','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "own profile read" on public.profiles for select using (auth.uid() = id);
create policy "own profile update" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
-- Plan, rewards and referral links are set only by the server (payments webhook, referral function).
revoke update on public.profiles from authenticated, anon;
grant update (full_name, country, level, course, institution, year_of_study, cgpa, cgpa_scale, interests, updated_at) on public.profiles to authenticated;

-- Consent log (NDPA: show what was agreed, when, which version)
create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  layer text not null check (layer in ('account','device')),
  key text not null,
  action text not null,
  version text not null,
  created_at timestamptz not null default now()
);
alter table public.consents enable row level security;
create policy "own consents" on public.consents for select using (auth.uid() = user_id);
create policy "add own consents" on public.consents for insert with check (auth.uid() = user_id);

-- ───────────────────────── Referrals ─────────────────────────
-- The number of sign-ups needed is private: it lives in private.settings, which the API can't reach.
create schema if not exists private;
revoke all on schema private from anon, authenticated;
create table private.settings (key text primary key, value jsonb not null);
alter table private.settings enable row level security; -- no policies: clients can't read it
insert into private.settings values ('referral_goal', '200'::jsonb), ('referral_reward_months', '12'::jsonb);

create table public.referrals (
  id bigint generated always as identity primary key,
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  referred_id uuid not null unique references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  reason text,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
alter table public.referrals enable row level security;
create policy "see my referrals" on public.referrals for select using (auth.uid() = referrer_id);

-- A referral counts once the new user's email is confirmed. Reaching the goal grants Plus.
create or replace function public.confirm_referral(p_referred uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_referrer uuid;
  v_count int;
  v_goal int := (select (value)::int from private.settings where key = 'referral_goal');
  v_months int := (select (value)::int from private.settings where key = 'referral_reward_months');
begin
  update referrals set status = 'confirmed', confirmed_at = now()
    where referred_id = p_referred and status = 'pending'
    returning referrer_id into v_referrer;
  if v_referrer is null then return; end if;
  select count(*) into v_count from referrals where referrer_id = v_referrer and status = 'confirmed';
  if v_count = v_goal then
    update profiles set plan = 'plus', plus_source = 'referral',
      plus_until = greatest(coalesce(plus_until, now()), now()) + make_interval(months => v_months)
      where id = v_referrer;
  end if;
end $$;
revoke all on function public.confirm_referral(uuid) from public, anon, authenticated;

-- What the tracker shows: the confirmed count and a stage (0-5). Stage thresholds are
-- non-linear and server-side, so the client never learns the goal.
create or replace function public.my_referral_progress() returns json
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
  v_goal int := (select (value)::int from private.settings where key = 'referral_goal');
  v_stage int;
begin
  select count(*) into v_count from referrals where referrer_id = auth.uid() and status = 'confirmed';
  v_stage := case
    when v_count >= v_goal then 5
    when v_count >= v_goal * 0.75 then 4
    when v_count >= v_goal * 0.45 then 3
    when v_count >= v_goal * 0.2 then 2
    when v_count >= greatest(1, v_goal * 0.05) then 1
    else 0 end;
  return json_build_object('confirmed', v_count, 'stage', v_stage, 'rewarded', v_count >= v_goal);
end $$;
revoke all on function public.my_referral_progress() from public, anon;
grant execute on function public.my_referral_progress() to authenticated;

-- ───────────────────────── Opportunities ─────────────────────────
create table public.opportunities (
  id text primary key,                         -- slug
  data jsonb not null,                         -- the full Opportunity record (src/data/types.ts)
  status text not null default 'review' check (status in ('review','published','expired','rejected')),
  deadline date,
  sources text[] not null default '{}',
  last_verified date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.opportunities enable row level security;
create policy "published are public" on public.opportunities for select using (status = 'published');
create index on public.opportunities (status, deadline);

create table public.opportunity_reports (
  id bigint generated always as identity primary key,
  opportunity_id text references public.opportunities(id) on delete cascade,
  user_id uuid references auth.users on delete set null,
  kind text not null check (kind in ('closed','wrong-details','scam','other')),
  note text,
  created_at timestamptz not null default now()
);
alter table public.opportunity_reports enable row level security;
create policy "report as yourself" on public.opportunity_reports for insert with check (auth.uid() = user_id);

-- ───────────────────────── Applications, letters, vault ─────────────────────────
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  opportunity_id text not null,
  status text not null default 'saved' check (status in ('saved','in-progress','submitted','decision')),
  checklist jsonb not null default '{}',
  statement jsonb,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.applications enable row level security;
create policy "own applications" on public.applications for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table public.letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  application_id uuid references public.applications(id) on delete set null,
  template text not null,
  details jsonb not null default '{}',
  answers jsonb not null default '[]',
  body text not null default '',
  share_token text unique,
  share_expires_at timestamptz,
  share_status text check (share_status in ('not-opened','opened','signed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.letters enable row level security;
create policy "own letters" on public.letters for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table public.letter_versions (
  id bigint generated always as identity primary key,
  letter_id uuid not null references public.letters(id) on delete cascade,
  by text not null check (by in ('you','referee','ai')),
  label text not null,
  body text not null,
  created_at timestamptz not null default now()
);
alter table public.letter_versions enable row level security;
create policy "own letter versions" on public.letter_versions for all
  using (exists (select 1 from public.letters l where l.id = letter_id and l.user_id = auth.uid()))
  with check (exists (select 1 from public.letters l where l.id = letter_id and l.user_id = auth.uid()));

create table public.vault_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  doc_type text not null,
  name text not null,
  storage_path text not null,               -- in the private "vault" bucket: <user_id>/<id>
  size_bytes int not null,
  mime text not null,
  created_at timestamptz not null default now()
);
alter table public.vault_documents enable row level security;
create policy "own documents" on public.vault_documents for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vault', 'vault', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "own vault files read" on storage.objects for select using (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own vault files write" on storage.objects for insert with check (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own vault files delete" on storage.objects for delete using (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);

-- ───────────────────────── Letterheads ─────────────────────────
create table public.letterheads (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.letterheads enable row level security;
create policy "letterheads are public" on public.letterheads for select using (true);

create table public.letterhead_requests (
  id bigint generated always as identity primary key,
  name text not null,
  user_id uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);
alter table public.letterhead_requests enable row level security;
create policy "request as yourself" on public.letterhead_requests for insert with check (auth.uid() = user_id);

-- ───────────────────────── Payments ─────────────────────────
create table public.payments (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  provider text not null default 'paystack',
  reference text unique not null,
  amount_kobo int not null,
  status text not null,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.payments enable row level security;
create policy "own payments" on public.payments for select using (auth.uid() = user_id);

-- ───────────────────────── New user → profile + referral ─────────────────────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ref uuid;
begin
  insert into profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  if new.raw_user_meta_data ? 'ref' then
    select id into v_ref from profiles where referral_code = lower(new.raw_user_meta_data->>'ref') and id <> new.id;
    if v_ref is not null then
      update profiles set referred_by = v_ref where id = new.id;
      insert into referrals (referrer_id, referred_id) values (v_ref, new.id) on conflict do nothing;
    end if;
  end if;
  if new.email_confirmed_at is not null then perform confirm_referral(new.id); end if;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.handle_user_confirmed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then perform confirm_referral(new.id); end if;
  return new;
end $$;
revoke all on function public.handle_user_confirmed() from public, anon, authenticated;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users for each row execute function public.handle_user_confirmed();

-- Which way an email signs in: 'none' (no account), 'email' (password) or 'google'. Used by the sign-in screen.
create or replace function public.account_method(p_email text) returns text
language sql stable security definer set search_path = auth, public as $$
  select coalesce((
    select case
      when coalesce(u.encrypted_password, '') <> '' then 'email'
      when exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google') then 'google'
      else 'email' end
    from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1
  ), 'none');
$$;
revoke all on function public.account_method(text) from public;
grant execute on function public.account_method(text) to anon, authenticated;

-- Messages people send from the app: support chat, privacy complaints, scam/listing reports.
-- Anyone can send; nobody can read them through the API (staff read them in Supabase).
create table public.inbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('support','privacy-complaint','scam-report','listing-report')),
  body text not null check (char_length(body) between 1 and 5000),
  reference text,
  email text check (email is null or char_length(email) <= 320),
  user_id uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.inbox enable row level security;
create policy "anyone can send" on public.inbox for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());
