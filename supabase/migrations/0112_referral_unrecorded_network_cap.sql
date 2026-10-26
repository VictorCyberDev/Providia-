-- Security review (public surfaces), finding PUB-07: the per-network anti-abuse cap could be skipped by simply not calling the network endpoint.
--
-- referral_record_network() (0075) applies the cap (referral_max_per_network accounts per referrer and network) and the same-network-as-referrer hold, but
-- ONLY when a network code is recorded, and recording is a best-effort browser call (POST /api/partners/referral/network) that an abuser can omit.
-- referral_evaluate() never required it, so N sock-puppet accounts that never called it were never capped: confirmed e-mail + two trivial behaviours
-- (profile fields, one saved id, both client-written) + 24 hours activated them, and the referrer's Plus reward follows at the goal.
--
-- Now: per referrer, at most referral_max_unrecorded_network (default 10) accounts with NO network code may activate without a person looking at them;
-- the next one is held (reason network_unrecorded) and appears in the admin review queue. A reviewed account (decided_by set) activates by the usual
-- rules. Accounts that did record a network are unaffected (their cap is the existing one). The rest of the function is unchanged from 0075.
-- This raises the cost of the attack from "N throwaway e-mails" to "N distinct networks"; it does not make sock puppets impossible (see
-- docs/SECURITY_REVIEW_PUBLIC.md, residual risk).
--
-- Rollback: restore referral_evaluate(uuid) from 0075; delete from private.settings where key = 'referral_max_unrecorded_network'.

insert into private.settings (key, value) values ('referral_max_unrecorded_network', '10'::jsonb) on conflict (key) do nothing;

create or replace function public.referral_evaluate(p_referred uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.referral_attributions%rowtype;
  v_min_hours int := coalesce((select (value)::int from private.settings where key = 'referral_min_activation_age_hours'), 24);
  v_confirmed boolean; st jsonb; p public.profiles%rowtype;
  v_behaviours text[] := '{}'; v_activated boolean := false; v_rewarded boolean := false; v_outcomes text[] := '{}';
  v_consent boolean; n int;
  v_unrec_cap int := coalesce((select (value)::int from private.settings where key = 'referral_max_unrecorded_network'), 10);
begin
  select * into a from public.referral_attributions where referred_id = p_referred for update;
  if not found then return jsonb_build_object('status', 'unattributed'); end if;
  if a.status = 'rejected' then return jsonb_build_object('status', 'rejected'); end if;
  select (email_confirmed_at is not null) into v_confirmed from auth.users where id = p_referred;
  if not coalesce(v_confirmed, false) then return jsonb_build_object('status', a.status, 'confirmed', false, 'behaviours', '[]'::jsonb); end if;
  if a.confirmed_at is null then
    update public.referral_attributions set confirmed_at = now() where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'email_confirmed');
  end if;

  select * into p from public.profiles where id = p_referred;
  select state into st from public.user_state where user_id = p_referred;
  st := coalesce(st, '{}'::jsonb);
  if coalesce(p.country, '') <> '' and p.level is not null then v_behaviours := array_append(v_behaviours, 'profile_completed'); end if;
  if jsonb_typeof(st->'saved') = 'array' and jsonb_array_length(st->'saved') >= 1 then v_behaviours := array_append(v_behaviours, 'saved_opportunity'); end if;
  if jsonb_typeof(st->'applications') = 'array' and exists (select 1 from jsonb_array_elements(st->'applications') x where x->>'status' in ('in-progress', 'submitted', 'decision')) then
    v_behaviours := array_append(v_behaviours, 'application_started');
  end if;
  if to_regclass('public.learn_enrollments') is not null then
    execute 'select count(*) from public.learn_enrollments where user_id = $1' into n using p_referred;
    if n >= 1 then v_behaviours := array_append(v_behaviours, 'learning_started'); end if;
  end if;
  perform public.referral_emit(p_referred, 'behaviour', b) from unnest(v_behaviours) b;

  if a.status = 'pending' and cardinality(v_behaviours) >= 2 and a.signed_up_at <= now() - make_interval(hours => v_min_hours) then
    -- PUB-07: an account whose network code was never recorded (the best-effort call was skipped) is not covered by the per-network cap. Only a
    -- few such accounts per referrer may activate on their own; the rest wait for a person (a reviewed account, decided_by set, is not held again).
    if a.network_hash is null and a.decided_by is null
       and (select count(*) from public.referral_attributions x where x.referrer_id = a.referrer_id and x.network_hash is null and x.status = 'activated') >= v_unrec_cap then
      update public.referral_attributions set status = 'held', reason = 'network_unrecorded' where referred_id = p_referred;
      perform public.referral_emit(p_referred, 'held', 'network_unrecorded');
      return jsonb_build_object('status', 'held', 'confirmed', true, 'behaviours', to_jsonb(v_behaviours), 'activatedNow', false, 'rewardedNow', false, 'outcomesRecorded', '[]'::jsonb);
    end if;
    update public.referral_attributions set status = 'activated', activated_at = now() where referred_id = p_referred;
    perform public.referral_emit(p_referred, 'activated');
    v_activated := true;
    v_rewarded := public.referral_reward_check(a.referrer_id);
  end if;

  -- Outcomes: only for activated accounts, only with the member's own consent to anonymous improvement, only counted in aggregate.
  if a.status = 'activated' or v_activated then
    v_consent := coalesce((st->'consents'->'anonImprove'->>'on')::boolean, false);
    if v_consent then
      if jsonb_typeof(st->'applications') = 'array' and exists (select 1 from jsonb_array_elements(st->'applications') x where x->>'status' in ('submitted', 'decision')) then
        if public.referral_emit(p_referred, 'outcome', 'application_submitted') then v_outcomes := array_append(v_outcomes, 'application_submitted'); end if;
      end if;
      if to_regclass('public.learn_course_completions') is not null then
        execute 'select count(*) from public.learn_course_completions where user_id = $1' into n using p_referred;
        if n >= 1 and public.referral_emit(p_referred, 'outcome', 'course_completed') then v_outcomes := array_append(v_outcomes, 'course_completed'); end if;
      end if;
    end if;
  end if;
  return jsonb_build_object('status', (select status from public.referral_attributions where referred_id = p_referred), 'confirmed', true,
    'behaviours', to_jsonb(v_behaviours), 'activatedNow', v_activated, 'rewardedNow', v_rewarded, 'outcomesRecorded', to_jsonb(v_outcomes));
end $$;
revoke all on function public.referral_evaluate(uuid) from public, anon, authenticated;
grant execute on function public.referral_evaluate(uuid) to service_role;
