-- M23 campus ambassadors (0077): status graph, campaigns, versioned approved resources, tracked links, k-anonymous dashboard, RLS.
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

do $$
declare u uuid := pg_temp.mkuser('amb@example.test'); r jsonb; a uuid; c uuid; res uuid; ver_ok boolean;
begin
  -- ── apply, idempotent ──
  r := public.ambassador_apply(u, 'University of Lagos', 'NG', 'I run the careers club.');
  a := (r->>'ambassadorId')::uuid;
  assert r->>'status' = 'applied' and (r->>'created')::boolean, 'applied';
  assert not (public.ambassador_apply(u, 'Other', 'NG', '')->>'created')::boolean, 'applying twice does not create a second row';
  assert pg_temp.fails($q$select public.ambassador_apply('$q$ || gen_random_uuid() || $q$', 'X University', 'NG', '')$q$, '%not_found%'), 'unknown user refused';
  assert pg_temp.fails($q$select public.ambassador_apply('$q$ || pg_temp.mkuser('short@example.test') || $q$', 'X', 'NG', '')$q$, '23514'), 'institution name required';

  -- ── the graph: applied -> approved -> active -> paused, no skipping ──
  assert pg_temp.fails($q$select public.ambassador_transition('$q$ || a || $q$', 'active', 'admin@example.test', null)$q$, '%bad_transition%'), 'cannot skip approval';
  assert pg_temp.fails($q$select public.ambassador_transition('$q$ || a || $q$', 'paused', 'admin@example.test', null)$q$, '%bad_transition%'), 'cannot pause an applicant';
  assert pg_temp.fails($q$select public.ambassador_transition('$q$ || a || $q$', 'approved', '', null)$q$, '%actor_required%'), 'an actor is required';
  -- links need an active ambassador and a live campaign
  insert into public.ambassador_campaigns (slug, name, status, created_by) values ('freshers-2026', 'Freshers 2026', 'draft', 'admin@example.test');
  assert pg_temp.fails($q$select public.ambassador_link_create('$q$ || u || $q$', 'freshers-2026', 'campus')$q$, '%not_active_ambassador%'), 'applicant cannot make ambassador links';
  perform public.ambassador_transition(a, 'approved', 'admin@example.test', 'looks good');
  assert pg_temp.fails($q$select public.ambassador_link_create('$q$ || u || $q$', 'freshers-2026', 'campus')$q$, '%not_active_ambassador%'), 'approved is not yet active';
  -- Since 0133 activation needs a live campaign and creates the first link itself.
  assert pg_temp.fails($q$select public.ambassador_transition('$q$ || a || $q$', 'active', 'self', null)$q$, '%campaign_not_live%'), 'activation needs a live campaign';
  update public.ambassador_campaigns set status = 'live' where slug = 'freshers-2026';
  r := public.ambassador_transition(a, 'active', 'self', null);
  assert (r->'referral'->>'created')::boolean and (select ambassador_id = a and campaign = 'freshers-2026' and channel = 'campus' from public.referral_links where code = r->'referral'->>'code'), 'activation creates the ambassador-tagged link';
  insert into public.ambassador_campaigns (slug, name, status, created_by) values ('draft-only', 'Draft only', 'draft', 'admin@example.test');
  assert pg_temp.fails($q$select public.ambassador_link_create('$q$ || u || $q$', 'draft-only', 'campus')$q$, '%campaign_not_live%'), 'draft campaign refused';
  assert not (public.ambassador_link_create(u, 'freshers-2026', 'campus')->>'created')::boolean, 'same link returned';
  assert pg_temp.fails($q$select public.ambassador_link_create('$q$ || u || $q$', 'no-such-campaign', 'campus')$q$, '%campaign_not_live%'), 'unknown campaign refused';
  perform public.ambassador_transition(a, 'paused', 'admin@example.test', 'term break');
  assert pg_temp.fails($q$select public.ambassador_link_create('$q$ || u || $q$', 'freshers-2026', 'campus')$q$, '%not_active_ambassador%'), 'paused ambassadors cannot make links';
  perform public.ambassador_transition(a, 'active', 'admin@example.test', null);
  perform public.ambassador_transition(a, 'paused', 'admin@example.test', null);
  perform public.ambassador_transition(a, 'rejected', 'admin@example.test', 'conduct');
  assert pg_temp.fails($q$select public.ambassador_transition('$q$ || a || $q$', 'active', 'admin@example.test', null)$q$, '%bad_transition%'), 'rejected is final';
  assert pg_temp.fails($q$update public.ambassadors set status = 'active' where id = '$q$ || a || $q$'$q$, '%bad_transition%'), 'the graph holds even for direct updates';
  assert (select count(*) from public.ambassador_status_log where ambassador_id = a) = 7, 'every step logged with its actor: ' || (select count(*) from public.ambassador_status_log where ambassador_id = a);
  assert not exists (select 1 from public.ambassador_status_log where ambassador_id = a and nullif(btrim(actor), '') is null), 'no anonymous status change';
end $$;

-- ── versioned approved resources ──
do $$
declare rid uuid; v2 boolean;
begin
  insert into public.ambassador_resources (slug, kind, title) values ('intro-message', 'message', 'Intro message') returning id into rid;
  insert into public.ambassador_resource_versions (resource_id, version, body) values (rid, 1, 'Find scholarships you actually qualify for: providia.app');
  assert pg_temp.fails($q$update public.ambassador_resource_versions set status = 'approved' where resource_id = '$q$ || rid || $q$'$q$, '23514'), 'approval needs a named approver';
  update public.ambassador_resource_versions set status = 'approved', approved_by = 'admin@example.test', approved_at = now() where resource_id = rid and version = 1;
  assert pg_temp.fails($q$update public.ambassador_resource_versions set body = 'Win money fast!' where resource_id = '$q$ || rid || $q$' and version = 1$q$, '%approved_version_immutable%'), 'an approved text cannot be edited';
  assert pg_temp.fails($q$update public.ambassador_resource_versions set status = 'draft' where resource_id = '$q$ || rid || $q$' and version = 1$q$, '%approved_version_immutable%'), 'an approved version cannot go back to draft';
  insert into public.ambassador_resource_versions (resource_id, version, body) values (rid, 2, 'A new wording is a new version');
  assert (select count(*) from public.ambassador_resource_versions where resource_id = rid and status = 'approved') = 1, 'drafts are not visible as approved';
  update public.ambassador_resource_versions set status = 'retired' where resource_id = rid and version = 1;
  assert pg_temp.fails($q$update public.ambassador_resource_versions set status = 'approved' where resource_id = '$q$ || rid || $q$' and version = 1$q$, '%approved_version_immutable%'), 'a retired version stays retired';
  assert pg_temp.fails($q$insert into public.ambassador_resource_versions (resource_id, version, body, asset_url) values ('$q$ || rid || $q$', 3, 'x', 'http://insecure.example/x.png')$q$, '23514'), 'assets must be https';
end $$;

-- ── dashboard: aggregate only, k-anonymity ──
do $$
declare
  u uuid := pg_temp.mkuser('amb2@example.test'); a uuid; code text; d jsonb; i int; x uuid; refs uuid[] := '{}';
begin
  a := (public.ambassador_apply(u, 'University of Ibadan', 'NG', '')->>'ambassadorId')::uuid;
  perform public.ambassador_transition(a, 'approved', 'admin@example.test', null);
  perform public.ambassador_transition(a, 'active', 'self', null);
  insert into public.ambassador_campaigns (slug, name, status, created_by) values ('orientation', 'Orientation week', 'live', 'admin@example.test');
  code := public.ambassador_link_create(u, 'orientation', 'campus')->>'code';
  for i in 1..30 loop perform public.referral_link_visit(code); end loop;
  for i in 1..4 loop x := pg_temp.mkuser('ref' || i || '@example.test', jsonb_build_object('ref', code)); refs := refs || x; end loop;
  d := public.ambassador_dashboard(u);
  assert (d->>'visits')::int = 30, 'visits shown (anonymous counter)';
  assert (d->'totals'->'signups'->>'suppressed')::boolean and d->'totals'->'signups'->'count' = 'null'::jsonb, 'four sign-ups are below k: suppressed, not shown: ' || d::text;
  assert (d->'breakdown'->0->'signups'->>'suppressed')::boolean, 'channel cell suppressed too';
  x := pg_temp.mkuser('ref5@example.test', jsonb_build_object('ref', code)); refs := refs || x;
  d := public.ambassador_dashboard(u);
  assert (d->'totals'->'signups'->>'count')::int = 5 and not (d->'totals'->'signups'->>'suppressed')::boolean, 'five sign-ups meet k';
  assert (d->'totals'->'activated'->>'suppressed')::boolean, 'zero activated is below k: suppressed';
  assert (d->'totals'->'outcomes'->>'suppressed')::boolean, 'outcomes below k are suppressed';
  -- activate 5, consent to outcomes for 5 -> shown
  update public.referral_attributions set signed_up_at = now() - interval '3 days' where ambassador_id = a;
  update auth.users set email_confirmed_at = now() where id = any (refs);
  insert into public.user_state (user_id, state) select r, '{"saved":["s"],"applications":[{"oppId":"s","status":"submitted"}],"consents":{"anonImprove":{"on":true}}}'::jsonb from unnest(refs) r;
  perform public.referral_evaluate(r) from unnest(refs) r;
  d := public.ambassador_dashboard(u);
  assert (d->'totals'->'activated'->>'count')::int = 5 and (d->'totals'->'outcomes'->>'count')::int = 5, 'activated and outcomes shown once at k: ' || d::text;
  -- no individual leaves the database: no referred id, no email, no per-person date
  assert not exists (select 1 from unnest(refs) r where d::text like '%' || r::text || '%'), 'no referred user id in the dashboard';
  assert d::text !~* '(@example|signed_up|activated_at|occurred|email|name)', 'no personal field in the dashboard: ' || d::text;
  assert (select array_agg(k order by k) from jsonb_object_keys(d) k) = array['breakdown', 'k', 'status', 'totals', 'visits'], 'dashboard shape is fixed';
  -- another ambassador sees none of it
  assert pg_temp.fails($q$select public.ambassador_dashboard('$q$ || pg_temp.mkuser('nobody@example.test') || $q$')$q$, '%not_found%'), 'a non-ambassador has no dashboard';
end $$;

-- ── RLS ──
do $$
declare u uuid := pg_temp.mkuser('rls-a@example.test'); w uuid := pg_temp.mkuser('rls-b@example.test'); a uuid;
begin
  a := (public.ambassador_apply(u, 'University of Abuja', 'NG', 'private motivation text')->>'ambassadorId')::uuid;
  perform public.ambassador_apply(w, 'Covenant University', 'NG', '');
  perform set_config('request.jwt.claim.sub', u::text, true);
  set local role authenticated;
  assert (select count(*) from public.ambassadors) = 1, 'a member sees only their own application';
  assert pg_temp.fails('select motivation from public.ambassadors', '42501'), 'motivation and admin notes are not granted to clients';
  assert pg_temp.fails('select count(*) from public.ambassador_status_log', '42501'), 'status log is not readable by clients';
  assert pg_temp.fails('update public.ambassadors set status = ''active''', '42501'), 'a member cannot approve themselves';
  assert pg_temp.fails('insert into public.ambassadors (user_id, institution) values (''' || u || ''', ''Self University'')', '42501'), 'clients cannot insert';
  assert pg_temp.fails('select count(*) from public.ambassador_campaigns', '42501') and pg_temp.fails('select count(*) from public.ambassador_resource_versions', '42501'), 'campaigns and resources are server-served';
  assert pg_temp.fails('select public.ambassador_dashboard(''' || u || ''')', '42501'), 'dashboard function is server only';
  assert pg_temp.fails('select public.ambassador_transition(''' || a || ''', ''approved'', ''me'', null)', '42501'), 'transition function is server only';
  reset role;
end $$;

rollback;
