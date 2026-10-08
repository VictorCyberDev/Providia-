-- Scenario tests for migrations/0017 (local throwaway database only; prints PASS lines, stops on the first failure).
-- Order: 0016_base_mirror.sql → migrations/0016_paystack.sql → 0017_base_mirror.sql → [BEFORE checks] → migrations/0017 → this file.
create or replace function pg_temp.u(p_plan text default 'free', p_until timestamptz default null, p_src text default null) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users values (v);
  insert into profiles (id, plan, plus_until, plus_source) values (v, p_plan, p_until, p_src);
  return v;
end $$;
create or replace function pg_temp.h(n text) returns text language sql as $$ select md5(n) || md5(n || 'x') $$; -- stands in for the 64-char HMAC

do $$
declare a uuid; b uuid; c uuid; d uuid; j json;
begin
  a := pg_temp.u(); j := start_plus_trial_for(a, pg_temp.h('net1'));
  assert (j->>'ok')::boolean, j::text;
  assert (select plan = 'plus' and plus_source = 'trial' and trial_used_at is not null and plus_until::date = (now() + interval '7 days')::date from profiles where id = a) and is_plus(a);
  raise notice 'PASS  1: trial works: 7 days of Plus, source trial (the constraint no longer rejects it)';

  j := start_plus_trial_for(a, pg_temp.h('net2'));
  assert j->>'reason' = 'already-plus', j::text;
  update profiles set plus_until = now() - interval '1 day' where id = a;
  j := start_plus_trial_for(a, pg_temp.h('net2'));
  assert j->>'reason' = 'used', j::text;
  raise notice 'PASS  2: once per account, even from another network after it ends';

  b := pg_temp.u(); j := start_plus_trial_for(b, pg_temp.h('net1'));
  assert j->>'reason' = 'network-used' and not is_plus(b) and (select trial_used_at is null from profiles where id = b), j::text;
  raise notice 'PASS  3: a second account on the same network is refused (and keeps its own trial unused)';

  c := pg_temp.u(); j := start_plus_trial_for(c, pg_temp.h('net3'));
  assert (j->>'ok')::boolean, j::text;
  raise notice 'PASS  4: another network can start its own trial';

  d := pg_temp.u(); j := start_plus_trial_for(d, null);
  assert j->>'reason' = 'no-network' and not is_plus(d), j::text;
  j := start_plus_trial_for(d, 'short');
  assert j->>'reason' = 'no-network', j::text;
  raise notice 'PASS  5: no network code (or a malformed one) → no trial';

  update private.trial_claims set claimed_at = now() - interval '366 days' where ip_hash = pg_temp.h('net1');
  j := start_plus_trial_for(b, pg_temp.h('net1'));
  assert (j->>'ok')::boolean, j::text;
  assert not exists (select 1 from private.trial_claims where claimed_at < now() - interval '365 days');
  raise notice 'PASS  6: after 12 months the old network code is deleted and the network can trial again';

  delete from auth.users where id = c;
  assert exists (select 1 from private.trial_claims where ip_hash = pg_temp.h('net3') and user_id is null);
  d := pg_temp.u(); j := start_plus_trial_for(d, pg_temp.h('net3'));
  assert j->>'reason' = 'network-used', j::text;
  raise notice 'PASS  7: deleting the account doesn''t free the network for another trial';

  d := pg_temp.u('plus', null, 'admin'); j := start_plus_trial_for(d, pg_temp.h('net9'));
  assert j->>'reason' = 'already-plus' and (select plus_until is null and plus_source = 'admin' from profiles where id = d), j::text;
  raise notice 'PASS  8: admin indefinite Plus is never turned into a 7-day trial';
end $$;

-- A paid user can't start a trial; a trial user who pays keeps the trial days and gets paid time after them (0016 rules).
do $$
declare a uuid; b uuid; r text := 'pv_trialpay_000001'; j json;
begin
  a := pg_temp.u();
  insert into payments (user_id, reference, amount_kobo, status, months) values (a, r, 550000, 'pending', 1);
  perform apply_paystack_payment(r, now(), 'card');
  j := start_plus_trial_for(a, pg_temp.h('net20'));
  assert j->>'reason' = 'already-plus', j::text;
  raise notice 'PASS  9: paying members can''t also start a trial';
  b := pg_temp.u(); j := start_plus_trial_for(b, pg_temp.h('net21'));
  r := 'pv_trialpay_000002';
  insert into payments (user_id, reference, amount_kobo, status, months) values (b, r, 550000, 'pending', 1);
  perform apply_paystack_payment(r, now(), 'card');
  assert (select stacked_after::date = (now() + interval '7 days')::date from payments where reference = r);
  assert (select paid_until::date = (now() + interval '37 days')::date from profiles where id = b);
  raise notice 'PASS 10: trial then payment → paid month starts when the trial ends (37 days in total)';
end $$;

-- Permissions: users can no longer self-start a trial (the old RPC skipped the network check) or call the new one.
do $$
declare a uuid := pg_temp.u();
begin
  perform set_config('request.jwt.claim.sub', a::text, true);
  begin set local role authenticated; perform start_plus_trial(); raise exception 'FAIL old rpc callable';
  exception when insufficient_privilege then null; end;
  begin set local role authenticated; perform start_plus_trial_for(a, md5('x') || md5('y')); raise exception 'FAIL new rpc callable';
  exception when insufficient_privilege then null; end;
  begin set local role authenticated; perform count(*) from private.trial_claims; raise exception 'FAIL claims readable';
  exception when insufficient_privilege then null; end;
  reset role;
  assert not is_plus(a);
  raise notice 'PASS 11: signed-in users can''t call either trial function or read the network codes';
end $$;

-- Referral reward: 3 months at the 200th confirmed referral.
do $$
declare ref uuid := pg_temp.u(); x uuid; i int;
begin
  assert (select (value)::int from private.settings where key = 'referral_reward_months') = 3;
  assert (select (value)::int from private.settings where key = 'referral_goal') = 200;
  for i in 1..200 loop
    x := pg_temp.u();
    insert into referrals (referrer_id, referred_id) values (ref, x);
    perform confirm_referral(x);
    if i = 199 then assert not is_plus(ref); end if;
  end loop;
  assert (select plan = 'plus' and plus_source = 'referral' and plus_until::date = (now() + interval '3 months')::date from profiles where id = ref) and is_plus(ref);
  raise notice 'PASS 12: the 200th confirmed referral gives exactly 3 months of Plus (199 gives nothing)';
end $$;
