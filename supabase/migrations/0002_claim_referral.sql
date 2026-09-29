-- Google sign-ups can't carry the inviter's code in user metadata, so a brand-new account claims it once.
-- Only within an hour of creating the account, only if no inviter is set yet, never yourself.
create or replace function public.claim_referral(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_ref uuid;
  v_created timestamptz;
  v_confirmed timestamptz;
begin
  if v_me is null or p_code is null then return; end if;
  select created_at, email_confirmed_at into v_created, v_confirmed from auth.users where id = v_me;
  if v_created is null or v_created < now() - interval '1 hour' then return; end if;
  if exists (select 1 from profiles where id = v_me and referred_by is not null) then return; end if;
  if exists (select 1 from referrals where referred_id = v_me) then return; end if;
  select id into v_ref from profiles where referral_code = lower(p_code) and id <> v_me;
  if v_ref is null then return; end if;
  update profiles set referred_by = v_ref where id = v_me;
  insert into referrals (referrer_id, referred_id) values (v_ref, v_me) on conflict do nothing;
  if v_confirmed is not null then perform confirm_referral(v_me); end if;
end $$;
revoke all on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;
