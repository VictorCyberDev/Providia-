-- Lead qualification (0114): nothing is drafted, approved or sent without a current QUALIFIED dossier; dossiers are append-only; counts about people are
-- hidden below 5. Run by scripts/rehearse-migrations.sh. Rolls back everything.
\set ON_ERROR_STOP on
begin;

create function pg_temp.fails(p_sql text, p_pattern text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then return sqlerrm like p_pattern or sqlstate = p_pattern;
end $$;

insert into public.opportunity_providers (id, slug, name, website_url) values ('provider:la', 'la', 'LA Foundation', 'https://la.org'), ('provider:lb', 'lb', 'LB Trust', 'https://lb.org');
insert into public.provider_domains (provider_id, domain, verification_state, verification_basis, verified_by, verified_at) values
  ('provider:la', 'la.org', 'verified', 'DNS TXT record and editorial review', 'editor@providia.test', now()),
  ('provider:lb', 'lb.org', 'unverified', null, null, null);
insert into public.provider_contacts (provider_id, purpose, kind, value, obtained_via, source_url, obtained_by) values
  ('provider:la', 'partnership', 'email', 'partnerships@la.org', 'provider_website', 'https://la.org/contact', 'editor@providia.test'),
  ('provider:lb', 'partnership', 'email', 'hello@lb.org', 'provider_website', 'https://lb.org/contact', 'editor@providia.test');

do $$
declare
  c_la bigint; c_lb bigint; pa uuid; d1 jsonb; d2 jsonb; id1 uuid; id2 uuid; o jsonb; oid uuid; h text; f jsonb; msg text;
  ev jsonb := '[{"key":"a","value":1},{"key":"b","value":2},{"key":"c","value":3}]';
  cr jsonb := '[{"id":"inventory","result":"pass"}]';
  plan jsonb := '{"goal":"g","ask":"a","rationale":"r","successSignal":"s"}';
begin
  select id into c_la from public.provider_contacts where value = 'partnerships@la.org';
  select id into c_lb from public.provider_contacts where value = 'hello@lb.org';
  pa := public.partners_ensure_partner('provider:la');

  -- ── no dossier, no draft (the old drafting door is closed too) ──
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'feed', 'opportunity_feed', 'S', 'B', 'admin@x')$q$, pa, c_la), '%dossier_required%'), 'content without a dossier is refused';
  assert public.leads_dossier_ok('provider:la') = 'dossier_required', 'no dossier means dossier_required';

  -- ── a dossier that is not qualified cannot be drafted from ──
  d1 := public.leads_record_dossier('provider:la', c_la, 'not_now', 'Wait', 30, cr, ev, '["q"]', null, null, 'agent');
  id1 := (d1->>'dossierId')::uuid;
  assert public.leads_dossier_ok('provider:la') = 'dossier_not_qualified', 'not_now is not usable';
  assert pg_temp.fails(format($q$select public.leads_draft_outreach(%L, 'S', 'B', 'admin@x')$q$, id1), '%dossier_not_qualified%'), 'a not_now dossier cannot be drafted from';

  -- ── a qualified dossier must be complete and its contact must pass every rule NOW ──
  assert pg_temp.fails($q$insert into public.lead_dossiers (provider_id, contact_id, state, reason, score, criteria, evidence, assessed_by) select 'provider:la', id, 'qualified', 'r', 80, '[]', '[]', 'x' from public.provider_contacts where value = 'partnerships@la.org'$q$, '23514'), 'qualified without an offer, plan and evidence violates the check';
  assert pg_temp.fails(format($q$select public.leads_record_dossier('provider:la', %s, 'qualified', 'r', 54, %L, %L, '[]', 'opportunity_feed', %L, 'agent')$q$, c_la, cr, ev, plan), '23514'), 'a score below 55 cannot be qualified';
  assert pg_temp.fails(format($q$select public.leads_record_dossier('provider:lb', %s, 'qualified', 'r', 80, %L, %L, '[]', 'opportunity_feed', %L, 'agent')$q$, c_lb, cr, ev, plan), '%provider_unverified%'), 'an unverified provider cannot be qualified, whatever the caller computed';
  assert pg_temp.fails(format($q$select public.leads_record_dossier('provider:la', %s, 'qualified', 'r', 80, %L, %L, '[]', 'opportunity_feed', %L, 'agent')$q$, c_lb, cr, ev, plan), '%contact_not_provider%'), 'another provider''s contact is refused';

  -- ── the good path ──
  d2 := public.leads_record_dossier('provider:la', c_la, 'qualified', 'Qualified', 80, cr, ev, '[]', 'opportunity_feed', plan, 'agent');
  id2 := (d2->>'dossierId')::uuid;
  assert (select superseded_at is not null from public.lead_dossiers where id = id1), 'the earlier dossier is superseded';
  assert (select count(*) from public.lead_dossiers where provider_id = 'provider:la' and superseded_at is null) = 1, 'exactly one current dossier per provider';
  assert public.leads_dossier_ok('provider:la') = 'ok', 'qualified and fresh is usable';
  assert pg_temp.fails(format($q$select public.leads_draft_outreach(%L, 'S', 'B', 'admin@x')$q$, id1), '%dossier_superseded%'), 'a superseded dossier cannot be drafted from';

  o := public.leads_draft_outreach(id2, 'A subject', 'A body', 'admin@x');
  oid := (o->>'outreachId')::uuid; h := o->>'contentHash';
  assert (select dossier_id = id2 and utility = 'opportunity_feed' and contact_id = c_la and topic = 'lead-opportunity-feed' from public.growth_outreach where id = oid), 'the draft takes utility, contact and topic from the dossier';

  -- ── a later assessment that is not qualified blocks approval of the existing draft ──
  perform public.leads_record_dossier('provider:la', c_la, 'not_now', 'Interest dropped', 20, cr, ev, '[]', null, null, 'agent');
  assert pg_temp.fails(format($q$select public.partners_approve_outreach(%L, 'admin@x', %L)$q$, oid, h), '%dossier_not_qualified%'), 'a draft cannot be approved once the latest dossier is not qualified';
  -- the open draft still exists, so qualifying the provider again is refused until that draft is dealt with
  assert pg_temp.fails(format($q$select public.leads_record_dossier('provider:la', %s, 'qualified', 'r', 82, %L, %L, '[]', 'opportunity_feed', %L, 'agent')$q$, c_la, cr, ev, plan), '%outreach_already_open%'), 'qualifying while a draft is open is refused';
end $$;
rollback;

-- Second block: staleness, immutability, facts, floors, outcomes.
begin;
create function pg_temp.fails(p_sql text, p_pattern text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then return sqlerrm like p_pattern or sqlstate = p_pattern;
end $$;
insert into public.opportunity_providers (id, slug, name, website_url) values ('provider:lc', 'lc', 'LC Fund', 'https://lc.org');
insert into public.provider_domains (provider_id, domain, verification_state, verification_basis, verified_by, verified_at) values ('provider:lc', 'lc.org', 'verified', 'DNS TXT record and editorial review', 'editor@providia.test', now());
insert into public.provider_contacts (provider_id, purpose, kind, value, obtained_via, source_url, obtained_by) values ('provider:lc', 'partnership', 'email', 'partnerships@lc.org', 'provider_website', 'https://lc.org/contact', 'editor@providia.test');

do $$
declare
  c bigint; d jsonb; did uuid; o jsonb; oid uuid; h text; f jsonb; i int;
  ev jsonb := '[{"key":"a","value":1},{"key":"b","value":2},{"key":"c","value":3}]';
  cr jsonb := '[{"id":"inventory","result":"pass"}]';
  plan jsonb := '{"goal":"g","ask":"a","rationale":"r","successSignal":"s"}';
begin
  select id into c from public.provider_contacts where value = 'partnerships@lc.org';

  -- ── facts: contact check, history, and counts hidden below the floor ──
  f := public.leads_provider_facts('provider:lc', array['/opportunities/lc-prize'], 30);
  assert f->'contact'->>'blocker' = 'ok', 'the eligible contact is reported with blocker ok';
  assert f->'demand'->'visitorDays' = 'null'::jsonb, 'no traffic is hidden (unknown), never reported as zero';
  for i in 1..4 loop insert into public.analytics_events (kind, visitor, path) values ('view', 'v' || i, '/opportunities/lc-prize'); end loop;
  f := public.leads_provider_facts('provider:lc', array['/opportunities/lc-prize'], 30);
  assert f->'demand'->'visitorDays' = 'null'::jsonb, 'four visitor-days is below the floor of 5 and is hidden';
  insert into public.analytics_events (kind, visitor, path) values ('view', 'v5', '/opportunities/lc-prize');
  for i in 1..5 loop insert into public.analytics_events (kind, visitor, path, name) values ('event', 'e' || i, '/opportunities/lc-prize', 'save_scholarship'); end loop;
  f := public.leads_provider_facts('provider:lc', array['/opportunities/lc-prize'], 30);
  assert (f->'demand'->>'visitorDays')::int = 5 and (f->'demand'->>'saves')::int = 5 and f->'demand'->'applyStarts' = 'null'::jsonb, 'five reaches the floor; the absent measure stays hidden';
  assert (public.briefing_interactions(7)->'pages') @> '[{"path":"/opportunities/lc-prize"}]'::jsonb, 'the interactions page lists pages at or above the floor';
  assert (public.briefing_interactions(7)->>'floor')::int = 5, 'the floor is reported';

  -- ── staleness and immutability ──
  d := public.leads_record_dossier('provider:lc', c, 'qualified', 'Qualified', 70, cr, ev, '[]', 'readiness_resources', plan, 'agent');
  did := (d->>'dossierId')::uuid;
  assert pg_temp.fails(format($q$update public.lead_dossiers set score = 99 where id = %L$q$, did), '%append_only%'), 'a dossier cannot be edited';
  assert pg_temp.fails(format($q$delete from public.lead_dossiers where id = %L$q$, did), '%append_only%'), 'a dossier cannot be deleted';
  o := public.leads_draft_outreach(did, 'Subject', 'Body', 'admin@x'); oid := (o->>'outreachId')::uuid; h := o->>'contentHash';
  assert (public.partners_approve_outreach(oid, 'admin@x', h)->>'approvedHash') = h, 'a human approves while the dossier is qualified and fresh';
  alter table public.lead_dossiers disable trigger lead_dossiers_immutable;
  update public.lead_dossiers set assessed_at = now() - interval '15 days' where id = did;
  alter table public.lead_dossiers enable trigger lead_dossiers_immutable;
  assert public.leads_dossier_ok('provider:lc') = 'dossier_stale', 'a dossier older than 14 days is stale';
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'manual', null, 'admin@x')$q$, oid), '%dossier_stale%'), 'a stale dossier blocks the send';

  -- ── outcomes: a decline suppresses the provider and shows in the facts ──
  alter table public.lead_dossiers disable trigger lead_dossiers_immutable;
  update public.lead_dossiers set assessed_at = now() where id = did;
  alter table public.lead_dossiers enable trigger lead_dossiers_immutable;
  perform public.partners_mark_dispatched(oid, 'manual', null, 'admin@x');
  assert (select status = 'sent' from public.growth_outreach where id = oid), 'sent after approval';
  assert (public.leads_pipeline()->>'sentAwaitingReply')::int = 1, 'the pipeline counts it as awaiting a reply';
  assert pg_temp.fails(format($q$select public.leads_record_outcome(%L, 'maybe', null, 'admin@x')$q$, oid), '%bad_outcome%'), 'only known outcomes are accepted';
  perform public.leads_record_outcome(oid, 'declined', 'Not interested', 'admin@x');
  f := public.leads_provider_facts('provider:lc', array[]::text[], 30);
  assert (f->'relationship'->>'suppressed')::boolean and f->'relationship'->>'lastOutcome' = 'declined', 'a decline suppresses the provider and is remembered';
  assert (public.leads_pipeline()->>'declined30d')::int = 1, 'declines are counted';
  assert jsonb_array_length(public.leads_outreach_log(30, 50)) = 1 and public.leads_outreach_log(30, 50)->0->>'providerName' = 'LC Fund', 'the outreach log lists who was contacted';

  -- ── briefing de-duplication ──
  assert public.briefing_claim('urgent', 'k1', 6, true) is true and public.briefing_claim('urgent', 'k1', 6, true) is false, 'the same alert is not sent twice inside its quiet period';
  assert public.briefing_claim('urgent', 'k1', 6, false) is true, 'dry-run and live are tracked separately';

  -- ── access: nothing here is callable by clients ──
  assert not has_function_privilege('anon', 'public.leads_queue(int)', 'execute') and not has_function_privilege('authenticated', 'public.leads_record_dossier(text, bigint, text, text, int, jsonb, jsonb, jsonb, text, jsonb, text)', 'execute')
     and not has_table_privilege('authenticated', 'public.lead_dossiers', 'select'), 'clients cannot reach the dossier tables or functions';
end $$;
rollback;
