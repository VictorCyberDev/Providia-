-- Paystack payments for Plus. The existing (unused) payments table gets the few columns it needs; nothing is dropped.
-- Rollback: the new columns are nullable/defaulted and can be dropped; grant_paid_plus can be dropped.
alter table public.payments add column if not exists months int not null default 1;
alter table public.payments add column if not exists currency text not null default 'NGN';
alter table public.payments add column if not exists channel text;
alter table public.payments add column if not exists applied_at timestamptz;

-- Extends Plus by p_days from whichever is later: now or the current end date (so paying during a trial or an
-- active month never loses days). Server only.
create or replace function public.grant_paid_plus(p_user uuid, p_days int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_until timestamptz;
begin
  insert into profiles (id) values (p_user) on conflict (id) do nothing;
  update profiles
     set plan = 'plus',
         plus_until = greatest(now(), coalesce(case when plan = 'plus' then plus_until end, now())) + make_interval(days => least(greatest(p_days, 1), 400)),
         plus_source = 'paystack'
   where id = p_user
  returning plus_until into v_until;
  return v_until;
end $$;
revoke all on function public.grant_paid_plus(uuid, int) from public, anon, authenticated;
