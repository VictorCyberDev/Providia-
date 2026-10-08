\set ON_ERROR_STOP 1
create or replace function t_user(p_plan text default 'free', p_until timestamptz default null, p_source text default null) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid();
begin insert into auth.users values (u); insert into profiles (id, plan, plus_until, plus_source) values (u, p_plan, p_until, p_source); return u; end $$;
create or replace function t_pay(u uuid, m int) returns text language plpgsql as $$
declare r text := 'pv_t_' || replace(gen_random_uuid()::text, '-', '');
begin insert into payments (user_id, reference, amount_kobo, status, months) values (u, r, 550000 * m, 'pending', m); return r; end $$;
create or replace function t_days(a timestamptz, b timestamptz) returns numeric language sql as $$ select round(extract(epoch from (b - a)) / 86400.0, 3) $$;
create or replace function pass(n int, msg text) returns void language plpgsql as $$ begin raise notice 'PASS %: %', lpad(n::text, 2), msg; end $$;

do $$ declare u uuid; r text; v timestamptz;
begin
  -- 1-3 new user + 1/3/12 months
  u := t_user(); r := t_pay(u, 1); v := apply_paystack_payment(r, now(), 'card');
  assert t_days(now(), v) = 30 and is_plus(u) and (select plan = 'free' and plus_until is null from profiles where id = u); perform pass(1, 'new user + 1 month → 30 days paid; trial/admin fields untouched');
  u := t_user(); r := t_pay(u, 3); v := apply_paystack_payment(r, now(), 'card'); assert t_days(now(), v) = 90; perform pass(2, 'new user + 3 months → 90 days');
  u := t_user(); r := t_pay(u, 12); v := apply_paystack_payment(r, now(), 'card'); assert t_days(now(), v) = 360; perform pass(3, 'new user + 12 months → 360 days');

  -- 4 trial running 5 more days + 1 month → paid starts after the trial; trial row unchanged
  u := t_user('plus', now() + interval '5 days', 'trial'); r := t_pay(u, 1); v := apply_paystack_payment(r, now(), 'card');
  assert t_days(now(), v) = 35 and (select plus_until = now() + interval '5 days' and plus_source = 'trial' from profiles where id = u);
  assert (select starts_at = now() + interval '5 days' from payments where reference = r); perform pass(4, 'trial + payment → paid runs after the trial ends (no trial days lost)');

  -- 5 active paid Plus + another payment → stacks after the first
  u := t_user(); r := t_pay(u, 1); perform apply_paystack_payment(r, now(), 'card'); r := t_pay(u, 1); v := apply_paystack_payment(r, now(), 'card');
  assert t_days(now(), v) = 60; perform pass(5, 'active paid Plus + payment → +30 days after the current end');

  -- 6 expired Plus (dated, ended 5 days ago) + payment → starts now
  u := t_user('plus', now() - interval '5 days', 'referral'); r := t_pay(u, 1); v := apply_paystack_payment(r, now(), 'card');
  assert t_days(now(), v) = 30 and (select stacked_after is null from payments where reference = r); perform pass(6, 'expired Plus + payment → 30 days from now');

  -- 7 admin indefinite + payment → stays indefinite, never gets an end date
  u := t_user('plus', null, 'admin'); r := t_pay(u, 3); perform apply_paystack_payment(r, now(), 'card');
  assert (select plan = 'plus' and plus_until is null and plus_source = 'admin' from profiles where id = u) and is_plus(u);
  perform pass(7, 'admin indefinite + payment → still indefinite (plus_until NULL, source admin)');

  -- 8 duplicate webhook → applied once
  u := t_user(); r := t_pay(u, 1); perform apply_paystack_payment(r, now(), 'card'); v := apply_paystack_payment(r, now(), 'card');
  assert v is null and (select count(*) = 1 from payments where user_id = u and applied_at is not null) and t_days(now(), (select paid_until from profiles where id = u)) = 30;
  perform pass(8, 'duplicate apply (webhook retry) → second call is a no-op');

  -- 16 refund → paid time gone, payment marked refunded
  u := t_user(); r := t_pay(u, 1); perform apply_paystack_payment(r, now(), 'card');
  assert refund_paystack_payment(r);
  assert not is_plus(u) and (select paid_until is null from profiles where id = u) and (select status = 'refunded' and starts_at is null from payments where reference = r);
  perform pass(16, 'refund → that payment''s Plus removed');
  -- 18 duplicate refund
  assert not refund_paystack_payment(r);
  assert (select count(*) = 1 from payments where reference = r and status = 'refunded'); perform pass(18, 'duplicate refund/reversal → no-op');
  -- refunded payment can't be re-applied by a late webhook
  assert apply_paystack_payment(r, now(), 'card') is null;
  assert not is_plus(u); perform pass(17, 'reversal/refund then late charge.success → stays refunded');

  -- 22 admin indefinite + refund → still indefinite
  u := t_user('plus', null, 'admin'); r := t_pay(u, 1); perform apply_paystack_payment(r, now(), 'card');
  perform refund_paystack_payment(r);
  assert (select plan = 'plus' and plus_until is null from profiles where id = u) and is_plus(u); perform pass(22, 'admin indefinite + refund → still indefinite');
end $$;

-- 19 / 20 / 21: overlapping payments with real dates (applied_at set as if bought on different days)
do $$ declare u uuid; a text; b text; c text; t0 timestamptz := now() - interval '10 days';
begin
  -- A (1 month) bought 10 days ago; B (3 months) bought 5 days ago while A was running.
  u := t_user(); a := t_pay(u, 1); b := t_pay(u, 3);
  perform apply_paystack_payment(a, now(), 'card'); perform apply_paystack_payment(b, now(), 'card');
  update payments set applied_at = t0 where reference = a; update payments set applied_at = t0 + interval '5 days' where reference = b;
  perform recompute_paid_plus(u);
  assert (select t_days(t0, paid_until) from profiles where id = u) = 120;                               -- A 30 + B 90 end to end
  assert (select t_days(starts_at, ends_at) from payments where reference = b) = 90;
  perform refund_paystack_payment(a);
  assert (select starts_at = t0 + interval '5 days' and t_days(starts_at, ends_at) = 90 from payments where reference = b);
  assert (select paid_until = t0 + interval '95 days' from profiles where id = u);
  perform pass(19, 'A + B, refund A → B keeps its full 90 days from its own purchase date');

  u := t_user(); a := t_pay(u, 1); b := t_pay(u, 3);
  perform apply_paystack_payment(a, now(), 'card'); perform apply_paystack_payment(b, now(), 'card');
  update payments set applied_at = t0 where reference = a; update payments set applied_at = t0 + interval '5 days' where reference = b;
  perform recompute_paid_plus(u); perform refund_paystack_payment(b);
  assert (select starts_at = t0 and t_days(starts_at, ends_at) = 30 from payments where reference = a);
  assert (select paid_until = t0 + interval '30 days' from profiles where id = u);
  perform pass(20, 'A + B, refund B → A keeps exactly its 30 days');

  -- A, B, C overlapping; refund the middle one.
  u := t_user(); a := t_pay(u, 1); b := t_pay(u, 3); c := t_pay(u, 12);
  perform apply_paystack_payment(a, now(), 'card'); perform apply_paystack_payment(b, now(), 'card'); perform apply_paystack_payment(c, now(), 'card');
  update payments set applied_at = t0 where reference = a; update payments set applied_at = t0 + interval '1 day' where reference = b; update payments set applied_at = t0 + interval '2 days' where reference = c;
  perform recompute_paid_plus(u);
  assert (select t_days(t0, paid_until) from profiles where id = u) = 480;
  perform refund_paystack_payment(b);
  assert (select t_days(starts_at, ends_at) = 30 from payments where reference = a) and (select starts_at = t0 + interval '30 days' and t_days(starts_at, ends_at) = 360 from payments where reference = c);
  assert (select t_days(t0, paid_until) from profiles where id = u) = 390;
  perform pass(21, 'A + B + C overlapping, refund B → A and C keep their full lengths');
end $$;

-- my_plan for each kind of Plus
do $$ declare u uuid; r text; j jsonb;
begin
  u := t_user('plus', null, 'admin'); r := t_pay(u, 1); perform apply_paystack_payment(r, now(), 'card');
  perform set_config('request.jwt.claim.sub', u::text, true); j := my_plan()::jsonb;
  assert (j ->> 'plus')::boolean and j ->> 'plusUntil' is null and j ->> 'source' = 'admin';
  u := t_user(); r := t_pay(u, 1); perform apply_paystack_payment(r, now(), 'card');
  perform set_config('request.jwt.claim.sub', u::text, true); j := my_plan()::jsonb;
  assert (j ->> 'plus')::boolean and j ->> 'source' = 'paystack' and j ->> 'plusUntil' is not null;
  u := t_user('plus', now() + interval '3 days', 'trial'); perform set_config('request.jwt.claim.sub', u::text, true); j := my_plan()::jsonb;
  assert (j ->> 'plus')::boolean and j ->> 'source' = 'trial';
  u := t_user('free'); perform set_config('request.jwt.claim.sub', u::text, true); j := my_plan()::jsonb;
  assert not (j ->> 'plus')::boolean;
  perform pass(0, 'my_plan: admin indefinite stays "no end", paid shows paystack, trial and free unchanged');
end $$;
