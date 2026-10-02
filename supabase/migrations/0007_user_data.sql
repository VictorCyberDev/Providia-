-- User data on the server: synced app state, private document storage, and account deletion with a grace period.

-- 1. The app's own data (profile answers, saved, applications, letters, vault index, notices…), one row per user.
create table if not exists public.user_state (
  user_id uuid primary key references auth.users on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.user_state enable row level security;
create policy "own state read" on public.user_state for select using (auth.uid() = user_id);
create policy "own state insert" on public.user_state for insert with check (auth.uid() = user_id);
create policy "own state update" on public.user_state for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 2. Vault documents: a private bucket; each user can only touch files under "<their user id>/".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vault', 'vault', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy "vault own read" on storage.objects for select to authenticated using (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "vault own insert" on storage.objects for insert to authenticated with check (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "vault own update" on storage.objects for update to authenticated using (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "vault own delete" on storage.objects for delete to authenticated using (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);

-- 3. Account deletion: scheduled with a 30-day grace period; the daily job purges due accounts.
create table if not exists public.account_deletions (
  user_id uuid primary key references auth.users on delete cascade,
  requested_at timestamptz not null default now(),
  purge_after timestamptz not null default now() + interval '30 days'
);
alter table public.account_deletions enable row level security;
create policy "own deletion read" on public.account_deletions for select using (auth.uid() = user_id);

create or replace function public.request_account_deletion() returns timestamptz
language sql security definer set search_path = public as $$
  insert into account_deletions (user_id) values (auth.uid())
  on conflict (user_id) do update set requested_at = account_deletions.requested_at
  returning purge_after;
$$;
create or replace function public.cancel_account_deletion() returns void
language sql security definer set search_path = public as $$
  delete from account_deletions where user_id = auth.uid();
$$;
revoke all on function public.request_account_deletion() from public, anon;
revoke all on function public.cancel_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;
grant execute on function public.cancel_account_deletion() to authenticated;
