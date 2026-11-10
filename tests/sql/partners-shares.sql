-- M23 value-moment shares (0076): a share exposes no private data unless the member chose the field, and claims are verified.
-- Run by scripts/rehearse-migrations.sh. Stops at the first violated expectation. Rolls back everything.
\set ON_ERROR_STOP on
begin;

create function pg_temp.mkuser(p_email text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin insert into auth.users (id, email) values (v, p_email); return v; end $$;
create function pg_temp.fails(p_sql text, p_pattern text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then return sqlerrm like p_pattern or sqlstate = p_pattern;
end $$;

do $$
declare o uuid := pg_temp.mkuser('owner@example.test'); s jsonb; v jsonb; tok text; i int;
begin
  -- profile data that must never reach a share
  update public.profiles set full_name = 'Ada Lovelace', country = 'NG', level = 'undergraduate', course = 'Mathematics', institution = 'Secret University', cgpa = 4.5, cgpa_scale = 5 where id = o;

  -- ── discovery share: public slugs only ──
  s := public.referral_share_create(o, 'opportunity_discovery', '{"opportunities":["chevening-scholarship","gates-cambridge"]}', '{}', 'whatsapp', 'term1');
  tok := s->>'token';
  assert tok ~ '^[a-f0-9]{20}$' and (s->>'linkCode') ~ '^[a-z0-9]{10}$', 'share token and link code';
  assert (select share_id is not null and channel = 'whatsapp' and campaign = 'term1' and moment = 'opportunity_discovery' from public.referral_links where code = s->>'linkCode'), 'the share has its own tracked link';
  v := public.referral_share_view(tok);
  assert v->'payload' = '{"opportunities":["chevening-scholarship","gates-cambridge"]}'::jsonb, 'view returns the frozen payload';
  assert v->>'linkCode' = s->>'linkCode', 'view returns the link code';
  assert not ((v - 'linkCode')::text ~* '(Ada|Lovelace|Secret University|Mathematics|(^|[^0-9.])4\.5([^0-9]|$)|undergraduate|owner@example|"owner|user_id)'), 'view leaks no account data: ' || v::text;
  assert (select view_count from public.referral_shares where token = tok) = 1, 'views are counted without identifying anyone';
  assert public.referral_share_view('not-a-token') is null and public.referral_share_view(repeat('0', 20)) is null, 'unknown tokens give nothing';

  -- ── forbidden keys and free text ──
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'opportunity_discovery', '{"opportunities":["a"],"email":"x@y.z"}', '{}', null, null)$q$, '%forbidden_key%'), 'email key refused';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'opportunity_discovery', '{"opportunities":["a"],"cgpa":"4.5"}', '{}', null, null)$q$, '%forbidden_key%'), 'cgpa key refused';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'opportunity_discovery', '{"opportunities":["<script>alert(1)</script>"]}', '{}', null, null)$q$, '%bad_payload%'), 'markup in a slug refused';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'opportunity_discovery', '{"opportunities":["a","b","c","d","e","f"]}', '{}', null, null)$q$, '%bad_payload%'), 'too many items refused';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'opportunity_discovery', '{"opportunities":[]}', '{}', null, null)$q$, '%bad_payload%'), 'empty list refused';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'nonsense', '{"opportunities":["a"]}', '{}', null, null)$q$, '%bad_moment%'), 'unknown moment refused';
  assert pg_temp.fails($q$insert into public.referral_shares (token, owner_id, moment, payload, expires_at) values (repeat('a', 20), '$q$ || o || $q$', 'opportunity_discovery', '{"name":"Ada"}', now() + interval '1 day')$q$, '23514'), 'the table itself refuses a key outside the allow-list';

  -- ── private result keys travel only when explicitly chosen ──
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'eligibility_insight', '{"opportunity":"chevening-scholarship","verdict":"likely"}', '{}', null, null)$q$, '%private_field_not_chosen%'), 'verdict not chosen -> refused';
  s := public.referral_share_create(o, 'eligibility_insight', '{"opportunity":"chevening-scholarship"}', '{}', null, null);
  assert not (public.referral_share_view(s->>'token')->'payload' ? 'verdict'), 'without choosing, only the fact that they looked is shared';
  s := public.referral_share_create(o, 'eligibility_insight', '{"opportunity":"chevening-scholarship","verdict":"likely"}', '{verdict}', null, null);
  assert public.referral_share_view(s->>'token')->'payload'->>'verdict' = 'likely' and public.referral_share_view(s->>'token')->'fields' = '["verdict"]'::jsonb, 'explicit choice is stored and flagged';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'eligibility_insight', '{"opportunity":"x"}', '{verdict}', null, null)$q$, '%bad_fields%'), 'choosing a field that is not there is refused';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'eligibility_insight', '{"opportunity":"x"}', '{email}', null, null)$q$, '%bad_fields%'), 'only result fields can be chosen';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'eligibility_insight', '{"opportunity":"x","verdict":"certain"}', '{verdict}', null, null)$q$, '%bad_payload%'), 'verdict is an enum';
  s := public.referral_share_create(o, 'readiness_diagnosis', '{"role":"ai-agent-engineer","band":"Building"}', '{band}', null, null);
  assert public.referral_share_view(s->>'token')->'payload'->>'band' = 'Building', 'readiness band shared on request';

  -- ── claims about progress are verified, never trusted ──
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'learning_milestone', '{"course":"ai-fundamentals","milestone":"completed"}', '{}', null, null)$q$, '%claim_unverified%'), 'unearned completion refused';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'learning_milestone', '{"course":"ai-fundamentals","milestone":"started"}', '{}', null, null)$q$, '%claim_unverified%'), 'unstarted course refused';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'application_milestone', '{"opportunity":"chevening-scholarship","status":"submitted"}', '{status}', null, null)$q$, '%claim_unverified%'), 'unsubmitted application refused';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'application_milestone', '{"opportunity":"chevening-scholarship","status":"submitted"}', '{}', null, null)$q$, '%private_field_not_chosen%'), 'the application status is a private result: not shared unless chosen';
  insert into public.user_state (user_id, state) values (o, '{"applications":[{"oppId":"chevening-scholarship","status":"submitted"}]}');
  s := public.referral_share_create(o, 'application_milestone', '{"opportunity":"chevening-scholarship","status":"submitted"}', '{status}', null, null);
  assert s->>'token' is not null, 'a verified application milestone can be shared';
  s := public.referral_share_create(o, 'application_milestone', '{"opportunity":"chevening-scholarship"}', '{}', null, null);
  assert not (public.referral_share_view(s->>'token')->'payload' ? 'status'), 'without choosing, only that they are applying is shared';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'application_milestone', '{"opportunity":"other-scholarship","status":"submitted"}', '{status}', null, null)$q$, '%claim_unverified%'), 'a different application is not verified by this one';
  insert into public.learn_course_versions (slug, version, content_hash, title, lesson_ids, skills, pass_mark, project_required, item_count)
    values ('ai-fundamentals', '1.0.0', repeat('a', 32), 'AI fundamentals', '{l1}', '{ai.x}', 0.7, false, 5);
  insert into public.learn_enrollments (user_id, slug, version) values (o, 'ai-fundamentals', '1.0.0');
  s := public.referral_share_create(o, 'learning_milestone', '{"course":"ai-fundamentals","milestone":"started"}', '{}', null, null);
  assert s->>'token' is not null, 'a verified enrolment can be shared';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'learning_milestone', '{"course":"ai-fundamentals","milestone":"completed"}', '{}', null, null)$q$, '%claim_unverified%'), 'enrolled is not completed';

  -- ── revoke, expiry, daily cap ──
  assert public.referral_share_revoke(o, tok), 'owner can revoke';
  assert public.referral_share_view(tok) is null, 'revoked share is gone';
  assert (select revoked_at is not null from public.referral_links where code = (select code from public.referral_links where share_id = (select id from public.referral_shares where token = tok))), 'its link stops attributing';
  assert not public.referral_share_revoke(pg_temp.mkuser('other@example.test'), (public.referral_share_create(o, 'opportunity_discovery', '{"opportunities":["x"]}', '{}', null, null)->>'token')), 'someone else cannot revoke it';
  update public.referral_shares set expires_at = now() - interval '1 second' where owner_id = o;
  assert public.referral_share_view((select token from public.referral_shares where owner_id = o limit 1)) is null, 'expired shares are gone';
  update private.settings set value = '2'::jsonb where key = 'share_daily_cap';
  assert pg_temp.fails($q$select public.referral_share_create('$q$ || o || $q$', 'opportunity_discovery', '{"opportunities":["cap"]}', '{}', null, null)$q$, '%share_cap%'), 'daily cap per member';
end $$;

-- ── clients cannot read payloads of other people, nor write ──
do $$
declare a uuid := pg_temp.mkuser('sa@example.test'); b uuid := pg_temp.mkuser('sb@example.test');
begin
  perform public.referral_share_create(a, 'opportunity_discovery', '{"opportunities":["x"]}', '{}', null, null);
  perform public.referral_share_create(b, 'opportunity_discovery', '{"opportunities":["y"]}', '{}', null, null);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  assert (select count(*) from public.referral_shares) = 1, 'a member sees only their own shares';
  assert pg_temp.fails('select payload from public.referral_shares', '42501'), 'payload column is not granted to clients';
  assert pg_temp.fails('select public.referral_share_view(''' || repeat('a', 20) || ''')', '42501'), 'view function is server only';
  assert pg_temp.fails('select public.referral_share_create(''' || a || ''', ''opportunity_discovery'', ''{"opportunities":["x"]}'', ''{}'', null, null)', '42501'), 'create function is server only';
  assert pg_temp.fails('insert into public.referral_shares (token, owner_id, moment, payload, expires_at) values (repeat(''b'', 20), ''' || a || ''', ''opportunity_discovery'', ''{}'', now())', '42501'), 'clients cannot insert shares';
  reset role;
end $$;

rollback;
