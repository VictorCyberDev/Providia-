-- M23 referral attribution (0075): invite -> signup -> activation -> outcome, rewards only after activation, anti-abuse, RLS.
-- Run by scripts/rehearse-migrations.sh. Stops at the first violated expectation. Rolls back everything.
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

-- Reward goal 3 so the test can reach it; velocity and network caps are the defaults unless a case changes them.
update private.settings set value = '3'::jsonb where key = 'referral_goal';

do $$
declare
  r uuid; a uuid; b uuid; c uuid; d uuid; l jsonb; code text; res jsonb; n int; st jsonb;
begin
  -- ── invite: a tracked link carries moment, channel and campaign ──
  r := pg_temp.mkuser('r@example.test');
  l := public.referral_link_create(r, 'opportunity_discovery', 'whatsapp', 'term1');
  code := l->>'code';
  assert code ~ '^[a-z0-9]{10}$' and (l->>'created')::boolean, 'link created';
  assert (public.referral_link_create(r, 'opportunity_discovery', 'whatsapp', 'term1')->>'code') = code, 'same tuple gives the same link';
  assert (public.referral_link_visit(code)->>'valid')::boolean, 'visit counted';
  perform public.referral_link_visit(code);
  assert (select visits from public.referral_link_visits limit 1) = 2, 'anonymous visit counter';
  assert not (public.referral_link_visit('nosuchcode')->>'valid')::boolean, 'unknown code is not valid';
  assert not exists (select 1 from information_schema.columns where table_name = 'referral_link_visits' and column_name in ('ip', 'user_agent', 'visitor', 'visitor_id', 'fingerprint')), 'no visitor identity column';

  -- ── signup through the link survives into attribution (existing trigger path, link code in metadata) ──
  a := pg_temp.mkuser('a@example.test', jsonb_build_object('ref', code));
  assert (select referrer_id = r and channel = 'whatsapp' and campaign = 'term1' and moment = 'opportunity_discovery' and status = 'pending' and link_id is not null from public.referral_attributions where referred_id = a), 'attribution carries referrer, channel, campaign, moment';
  assert (select source_channel = 'whatsapp' and campaign = 'term1' from public.referrals where referred_id = a), 'existing referrals row extended';
  assert (select referred_by = r from public.profiles where id = a), 'profile.referred_by still set';
  assert exists (select 1 from public.referral_funnel_events where referred_id = a and kind = 'signup' and channel = 'whatsapp'), 'signup event written';
  -- the member's own profile code still works (legacy invite links)
  b := pg_temp.mkuser('b@example.test', jsonb_build_object('ref', (select referral_code from public.profiles where id = r)));
  assert (select channel = 'direct' and link_id is null from public.referral_attributions where referred_id = b), 'legacy profile code still attributes (channel direct)';

  -- ── anti-abuse: self referral is impossible ──
  perform public.referral_attach(r, code);
  assert not exists (select 1 from public.referral_attributions where referred_id = r), 'self referral refused';
  assert pg_temp.fails($q$insert into public.referral_attributions (referred_id, referrer_id) values ('$q$ || r || $q$', '$q$ || r || $q$')$q$, '23514'), 'table forbids self attribution';
  -- a second inviter cannot steal an already attributed account
  perform public.referral_attach(a, (select referral_code from public.profiles where id = b));
  assert (select referrer_id = r from public.referral_attributions where referred_id = a), 'first inviter wins';

  -- ── confirming an email does NOT reward and does NOT activate ──
  update auth.users set email_confirmed_at = now() where id in (a, b);
  assert exists (select 1 from public.referral_funnel_events where referred_id = a and kind = 'email_confirmed'), 'email_confirmed event';
  assert (select status from public.referral_attributions where referred_id = a) = 'pending', 'confirmation alone leaves the account pending';
  assert (select plan from public.profiles where id = r) = 'free', 'no reward on confirmation';

  -- ── activation: needs 2 behaviours AND account age; never from confirmation alone ──
  res := public.referral_evaluate(a);
  assert res->>'status' = 'pending' and jsonb_array_length(res->'behaviours') = 0, 'no behaviours -> pending: ' || res::text;
  insert into public.user_state (user_id, state) values (a, '{"saved":["x-scholarship"],"applications":[{"oppId":"x-scholarship","status":"in-progress"}],"consents":{"anonImprove":{"on":false}}}');
  res := public.referral_evaluate(a);
  assert res->'behaviours' @> '"saved_opportunity"' and res->'behaviours' @> '"application_started"', 'two behaviours seen';
  assert res->>'status' = 'pending', 'too young to activate (24 hours): ' || res::text;
  update public.referral_attributions set signed_up_at = now() - interval '2 days' where referred_id = a;
  res := public.referral_evaluate(a);
  assert res->>'status' = 'activated' and (res->>'activatedNow')::boolean, 'activated: ' || res::text;
  assert exists (select 1 from public.referral_funnel_events where referred_id = a and kind = 'activated'), 'activated event';
  assert (select activated_at is not null from public.referral_attributions where referred_id = a), 'activated_at set';
  res := public.referral_evaluate(a);
  assert not (res->>'activatedNow')::boolean, 'evaluating again is a no-op';
  assert (select count(*) from public.referral_funnel_events where referred_id = a and kind = 'activated') = 1, 'one activated event';
  assert (select plan from public.profiles where id = r) = 'free', 'one activation is below the goal: no reward yet';

  -- ── outcomes only with the member's own consent ──
  update public.user_state set state = jsonb_set(state, '{applications,0,status}', '"submitted"') where user_id = a;
  res := public.referral_evaluate(a);
  assert not exists (select 1 from public.referral_funnel_events where referred_id = a and kind = 'outcome'), 'no outcome without consent';
  update public.user_state set state = jsonb_set(state, '{consents,anonImprove,on}', 'true') where user_id = a;
  res := public.referral_evaluate(a);
  assert res->'outcomesRecorded' @> '"application_submitted"', 'outcome recorded with consent: ' || res::text;
  assert exists (select 1 from public.referral_funnel_events where referred_id = a and kind = 'outcome' and detail = 'application_submitted' and channel = 'whatsapp' and campaign = 'term1'), 'outcome keeps the original attribution';

  -- ── reward after activation only, exactly once ──
  c := pg_temp.mkuser('c@example.test', jsonb_build_object('ref', code));
  d := pg_temp.mkuser('d@example.test', jsonb_build_object('ref', code));
  update auth.users set email_confirmed_at = now() where id in (c, d);
  update public.referral_attributions set signed_up_at = now() - interval '2 days' where referred_id in (b, c, d);
  insert into public.user_state (user_id, state) select u, '{"saved":["y"],"applications":[{"oppId":"y","status":"in-progress"}]}' from unnest(array[b, c, d]) u;
  assert (select plan from public.profiles where id = r) = 'free', 'three confirmed accounts, zero extra activations: still no reward';
  perform public.referral_evaluate(b);
  assert (select plan from public.profiles where id = r) = 'free', 'two activated of three needed';
  perform public.referral_evaluate(c);
  assert (select plan = 'plus' and plus_source = 'referral' from public.profiles where id = r), 'reward granted when the third account ACTIVATES';
  assert (select count(*) from public.referral_rewards where referrer_id = r) = 1, 'reward row';
  perform public.referral_evaluate(d);
  assert (select count(*) from public.referral_rewards where referrer_id = r) = 1, 'rewarded once only';
  perform set_config('request.jwt.claim.sub', r::text, true);
  assert (public.my_referral_progress()->>'activated')::int = 4 and (public.my_referral_progress()->>'rewarded')::boolean, 'progress counts activated accounts';
end $$;

-- ── velocity and network anti-abuse ──
do $$
declare r uuid; code text; u uuid[] := '{}'; x uuid; i int; res jsonb;
begin
  update private.settings set value = '3'::jsonb where key = 'referral_velocity_24h';
  r := pg_temp.mkuser('rv@example.test');
  code := public.referral_link_create(r, 'general', 'direct', '')->>'code';
  for i in 1..4 loop
    x := pg_temp.mkuser('v' || i || '@example.test', jsonb_build_object('ref', code));
    u := u || x;
  end loop;
  assert (select count(*) from public.referral_attributions where referrer_id = r and status = 'held' and reason = 'velocity') = 1, 'fourth sign-up in a day is held (velocity)';
  assert (select status from public.referral_attributions where referred_id = u[4]) = 'held', 'the newest one is the held one';
  update public.referral_attributions set signed_up_at = now() - interval '2 days' where referred_id = u[4];
  update auth.users set email_confirmed_at = now() where id = u[4];
  insert into public.user_state (user_id, state) values (u[4], '{"saved":["y"],"applications":[{"oppId":"y","status":"in-progress"}]}');
  res := public.referral_evaluate(u[4]);
  assert res->>'status' = 'held' and not (res->>'activatedNow')::boolean, 'a held account cannot activate';
  res := public.referral_review(u[4], 'release', 'admin@example.test');
  assert res->>'status' = 'pending', 'release returns it to pending';
  res := public.referral_evaluate(u[4]);
  assert res->>'status' = 'activated', 'after release it can activate by the same rules';
  assert public.referral_review(u[1], 'reject', 'admin@example.test')->>'status' = 'rejected', 'reject is final';
  assert (public.referral_evaluate(u[1])->>'status') = 'rejected', 'rejected stays rejected';
  assert pg_temp.fails($q$select public.referral_review('$q$ || u[1] || $q$', 'release', 'admin@example.test')$q$, '%bad_transition%'), 'cannot release a rejected account';
  assert pg_temp.fails($q$select public.referral_review('$q$ || u[2] || $q$', 'release', '')$q$, '%actor_required%'), 'review needs an actor';
end $$;

update private.settings set value = '30'::jsonb where key = 'referral_velocity_24h';
do $$
declare r uuid; code text; a uuid; b uuid; c uuid; d uuid; res jsonb; h text := pg_temp.h('campus-wifi');
begin
  r := pg_temp.mkuser('rn@example.test');
  code := public.referral_link_create(r, 'general', 'direct', '')->>'code';
  a := pg_temp.mkuser('na@example.test', jsonb_build_object('ref', code));
  b := pg_temp.mkuser('nb@example.test', jsonb_build_object('ref', code));
  c := pg_temp.mkuser('nc@example.test', jsonb_build_object('ref', code));
  assert not (public.referral_record_network(a, null)->>'recorded')::boolean and not (public.referral_record_network(a, 'short')->>'recorded')::boolean, 'no usable network code: unknown stays unknown';
  assert (select status from public.referral_attributions where referred_id = a) = 'pending', 'unknown network does not penalise';
  assert (public.referral_record_network(a, h)->>'recorded')::boolean and (public.referral_record_network(b, h)->>'recorded')::boolean, 'two accounts on one network allowed';
  assert not (public.referral_record_network(a, h)->>'recorded')::boolean, 'a network code is recorded once';
  res := public.referral_record_network(c, h);
  assert (res->>'held')::boolean and res->>'reason' = 'network_cap', 'third account on the same network is held: ' || res::text;
  -- a different referrer on the same network is unaffected (campuses share networks)
  declare r2 uuid := pg_temp.mkuser('rn2@example.test'); c2 text := public.referral_link_create(r2, 'general', 'direct', '')->>'code'; x uuid;
  begin
    x := pg_temp.mkuser('nx@example.test', jsonb_build_object('ref', c2));
    assert not (public.referral_record_network(x, h)->>'held')::boolean, 'other referrers are not capped by this referrer''s network';
  end;
  -- same network as the referrer's own trial claim (same keyed hash construction as the trial flow)
  insert into private.trial_claims (ip_hash, user_id) values (pg_temp.h('home'), r);
  d := pg_temp.mkuser('nd@example.test', jsonb_build_object('ref', code));
  res := public.referral_record_network(d, pg_temp.h('home'));
  assert (res->>'held')::boolean and res->>'reason' = 'same_network_as_referrer', 'account from the referrer''s own network is held: ' || res::text;
  assert (select status from public.referral_attributions where referred_id = d) = 'held', 'held, not rewarded';
  -- network is only recorded close to sign-up
  update public.referral_attributions set signed_up_at = now() - interval '3 days', network_hash = null where referred_id = c;
  assert res is not null and public.referral_record_network(c, pg_temp.h('later'))->>'reason' = 'too_late', 'late network observations are ignored';
end $$;

-- ── RLS and function privileges: nothing here is reachable by a client ──
do $$
declare r uuid := pg_temp.mkuser('rls@example.test'); code text := public.referral_link_create(r, 'general', 'direct', '')->>'code'; other uuid := pg_temp.mkuser('rls2@example.test');
begin
  perform public.referral_link_create(other, 'general', 'direct', '');
  perform set_config('request.jwt.claim.sub', r::text, true);
  set local role authenticated;
  assert (select count(*) from public.referral_links) = 1, 'a member sees only their own links';
  assert pg_temp.fails('select count(*) from public.referral_attributions', '42501'), 'attributions not readable by clients';
  assert pg_temp.fails('select count(*) from public.referral_funnel_events', '42501'), 'funnel events not readable by clients';
  assert pg_temp.fails('select count(*) from public.referral_rewards', '42501'), 'rewards not readable by clients';
  assert pg_temp.fails('select count(*) from public.referral_link_visits', '42501'), 'visit counters not readable by clients';
  assert pg_temp.fails('insert into public.referral_links (code, owner_id) values (''abcdefghij'', ''' || r || ''')', '42501'), 'clients cannot create links directly';
  assert pg_temp.fails('select public.referral_evaluate(''' || r || ''')', '42501'), 'clients cannot run evaluation';
  assert pg_temp.fails('select public.referral_record_network(''' || r || ''', ''' || repeat('a', 40) || ''')', '42501'), 'clients cannot record a network';
  assert pg_temp.fails('select public.referral_review(''' || r || ''', ''reject'', ''x'')', '42501'), 'clients cannot review';
  assert pg_temp.fails('select public.referral_link_create(''' || r || ''', ''general'', ''direct'', '''')', '42501'), 'clients cannot call the link function';
  reset role;
  set local role anon;
  assert pg_temp.fails('select count(*) from public.referral_links', '42501'), 'anon sees nothing';
  reset role;
end $$;

-- no identity columns anywhere in the ledger: no email, name, ip, user agent
do $$
begin
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name in ('referral_funnel_events', 'referral_attributions', 'referral_links', 'referral_link_visits', 'referral_shares')
    and column_name ~ '(email|name|ip_|user_agent|fingerprint|phone|device)'), 'referral tables hold no identity columns';
end $$;

rollback;
