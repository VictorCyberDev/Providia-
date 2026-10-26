-- Security review (public surfaces) PUB-07: the per-network referral cap cannot be skipped by not recording a network, and a referrer
-- cannot be activated into a reward by accounts that never identified a network beyond a small allowance. Also re-checks that the reward
-- never precedes activation and that no client can call the referral functions. Run by scripts/rehearse-migrations.sh. Rolls back.
\set ON_ERROR_STOP on
begin;

create function pg_temp.mkuser(p_email text, p_meta jsonb default '{}') returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin insert into auth.users (id, email, raw_user_meta_data) values (v, p_email, p_meta); return v; end $$;
create function pg_temp.fails(p_sql text, p_pattern text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then return sqlerrm like p_pattern or sqlstate = p_pattern;
end $$;
create function pg_temp.h(n text) returns text language sql as $$ select md5(n) || md5(n || 'x') $$;

update private.settings set value = '3'::jsonb where key = 'referral_max_unrecorded_network';
update private.settings set value = '1000'::jsonb where key = 'referral_goal';

do $$
declare
  r uuid; code text; x uuid; i int; res jsonb; u uuid[] := '{}'; hasnet uuid;
begin
  r := pg_temp.mkuser('sec-r@example.test');
  code := public.referral_link_create(r, 'general', 'direct', '')->>'code';
  -- six sock-puppet accounts that never record a network, each with a confirmed e-mail and two (client-written) behaviours, older than a day
  for i in 1..6 loop
    x := pg_temp.mkuser('sec-p' || i || '@example.test', jsonb_build_object('ref', code));
    u := u || x;
  end loop;
  update auth.users set email_confirmed_at = now() where id = any(u);
  update public.referral_attributions set signed_up_at = now() - interval '2 days' where referred_id = any(u);
  insert into public.user_state (user_id, state) select p, '{"saved":["s"],"applications":[{"oppId":"s","status":"in-progress"}]}' from unnest(u) p;

  for i in 1..6 loop res := public.referral_evaluate(u[i]); end loop;
  assert (select count(*) from public.referral_attributions where referrer_id = r and status = 'activated') = 3, 'only the allowance (3) of unrecorded-network accounts activates, got ' || (select count(*) from public.referral_attributions where referrer_id = r and status = 'activated');
  assert (select count(*) from public.referral_attributions where referrer_id = r and status = 'held' and reason = 'network_unrecorded') = 3, 'the rest are held for review';
  assert exists (select 1 from public.referral_funnel_events where referred_id = u[6] and kind = 'held' and detail = 'network_unrecorded'), 'the hold is on the ledger';
  assert not exists (select 1 from public.referral_funnel_events where referred_id = u[6] and kind = 'activated'), 'a held account has no activated event';
  res := public.referral_evaluate(u[6]);
  assert res->>'status' = 'held' and not (res->>'activatedNow')::boolean, 'evaluating a held account again changes nothing';
  assert (select count(*) from public.referral_attributions where referrer_id = r and status = 'activated') = 3, 'still three activated';

  -- an account that DID record a network is under the existing per-network cap instead, and is not blocked by the unrecorded allowance
  hasnet := pg_temp.mkuser('sec-net@example.test', jsonb_build_object('ref', code));
  perform public.referral_record_network(hasnet, pg_temp.h('lab-wifi'));
  update auth.users set email_confirmed_at = now() where id = hasnet;
  update public.referral_attributions set signed_up_at = now() - interval '2 days' where referred_id = hasnet;
  insert into public.user_state (user_id, state) values (hasnet, '{"saved":["s"],"applications":[{"oppId":"s","status":"in-progress"}]}');
  res := public.referral_evaluate(hasnet);
  assert res->>'status' = 'activated', 'a recorded network is unaffected: ' || res::text;

  -- a person can release a held account; it then activates by the usual rules and is not held again
  res := public.referral_review(u[4], 'release', 'admin@example.test');
  assert res->>'status' = 'pending', 'release returns it to pending';
  res := public.referral_evaluate(u[4]);
  assert res->>'status' = 'activated', 'a reviewed account activates: ' || res::text;

  -- the allowance is per referrer: another referrer's unrecorded accounts are not counted against this one
  declare r2 uuid; c2 text; y uuid;
  begin
    r2 := pg_temp.mkuser('sec-r2@example.test');
    c2 := public.referral_link_create(r2, 'general', 'direct', '')->>'code';
    y := pg_temp.mkuser('sec-q1@example.test', jsonb_build_object('ref', c2));
    update auth.users set email_confirmed_at = now() where id = y;
    update public.referral_attributions set signed_up_at = now() - interval '2 days' where referred_id = y;
    insert into public.user_state (user_id, state) values (y, '{"saved":["s"],"applications":[{"oppId":"s","status":"in-progress"}]}');
    assert public.referral_evaluate(y)->>'status' = 'activated', 'the allowance is per referrer';
  end;

  -- no reward before the goal, whatever the number of held accounts
  assert (select plan from public.profiles where id = r) = 'free' and not exists (select 1 from public.referral_rewards where referrer_id = r), 'no reward from held accounts';
end $$;

-- clients cannot call any referral function (only claim_referral and my_referral_progress are theirs)
do $$
declare f text;
begin
  foreach f in array array['referral_evaluate(uuid)', 'referral_record_network(uuid, text)', 'referral_review(uuid, text, text)', 'referral_attach(uuid, text)', 'referral_admin_held(integer)', 'referral_link_create(uuid, text, text, text)', 'referral_reward_check(uuid)'] loop
    assert not has_function_privilege('anon', 'public.' || f, 'execute') and not has_function_privilege('authenticated', 'public.' || f, 'execute'), f || ' must not be client callable';
  end loop;
end $$;

rollback;
