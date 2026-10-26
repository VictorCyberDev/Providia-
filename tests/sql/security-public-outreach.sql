-- Security review (public surfaces) PUB-01: partner outreach cannot be emailed twice, and a closed outreach cannot be moved back to "sent".
-- Run by scripts/rehearse-migrations.sh. Rolls back everything. The multi-session race itself is tests/sql/security-public-concurrency.sh.
\set ON_ERROR_STOP on
begin;
update private.settings set value = 'false'::jsonb where key = 'outreach_requires_dossier'; -- these tests cover the controls that exist without a dossier; tests/sql/leads-qualification.sql covers the dossier gate

create function pg_temp.fails(p_sql text, p_pattern text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then return sqlerrm like p_pattern or sqlstate = p_pattern;
end $$;

insert into public.opportunity_providers (id, slug, name, website_url) values ('provider:sa', 'sa', 'SA Foundation', 'https://sa.org'), ('provider:sb', 'sb', 'SB Foundation', 'https://sb.org');
insert into public.provider_domains (provider_id, domain, verification_state, verification_basis, verified_by, verified_at) values
  ('provider:sa', 'sa.org', 'verified', 'DNS TXT record and editorial review', 'editor@providia.test', now()),
  ('provider:sb', 'sb.org', 'verified', 'DNS TXT record and editorial review', 'editor@providia.test', now());
insert into public.provider_contacts (provider_id, purpose, kind, value, obtained_via, source_url, obtained_by) values
  ('provider:sa', 'partnership', 'email', 'partnerships@sa.org', 'provider_website', 'https://sa.org/contact', 'editor@providia.test'),
  ('provider:sb', 'partnership', 'email', 'partnerships@sb.org', 'provider_website', 'https://sb.org/contact', 'editor@providia.test');

do $$
declare
  sa uuid; sb uuid; c_sa bigint; c_sb bigint; d jsonb; o uuid; o2 uuid; r jsonb;
begin
  select id into c_sa from public.provider_contacts where value = 'partnerships@sa.org';
  select id into c_sb from public.provider_contacts where value = 'partnerships@sb.org';
  sa := public.partners_ensure_partner('provider:sa'); sb := public.partners_ensure_partner('provider:sb');

  d := public.partners_draft_outreach(sa, c_sa, 'email', 'feed', 'opportunity_feed', 'A free feed', 'Hello. A free feed of verified opportunities.', 'admin@providia.test');
  o := (d->>'outreachId')::uuid;

  -- nothing is claimable before approval, and the claim does not reveal the recipient
  r := public.partners_claim_send(o, 'admin@providia.test');
  assert not (r->>'ok')::boolean and r->>'reason' = 'not_approved' and not (r ? 'to'), 'an unapproved message cannot be claimed and no address is revealed';
  assert pg_temp.fails(format($q$select public.partners_claim_send(%L, '')$q$, o), '%actor_required%'), 'a claim needs a named human';
  assert not (public.partners_claim_send(gen_random_uuid(), 'a@b.c')->>'ok')::boolean, 'an unknown outreach cannot be claimed';
  perform public.partners_approve_outreach(o, 'admin@providia.test', d->>'contentHash');

  -- an email mark without a claim is refused: the dispatch route cannot skip the exclusive step
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'email', 'm0', 'admin@providia.test')$q$, o), '%no_send_claim%'), 'mode email needs a claim';

  -- the first claim wins; the second caller is told a send is in flight and must not email
  r := public.partners_claim_send(o, 'admin-one@providia.test');
  assert (r->>'ok')::boolean and r->>'to' = 'partnerships@sa.org', 'the first claim wins';
  r := public.partners_claim_send(o, 'admin-two@providia.test');
  assert not (r->>'ok')::boolean and r->>'reason' = 'send_in_flight' and not (r ? 'to'), 'the second claim is refused with no address';
  assert (select count(*) from public.partner_outreach_send_claims where outreach_id = o) = 1 and (select claimed_by = 'admin-one@providia.test' from public.partner_outreach_send_claims where outreach_id = o), 'exactly one claim, held by the winner';

  -- a mailer that did not accept the message releases the claim; the same message can then be tried again, and only then
  assert public.partners_release_send_claim(o, 'mailer_not_accepted'), 'release by the holder path';
  assert not public.partners_release_send_claim(o, 'again'), 'releasing twice changes nothing';
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'email', 'm1', 'admin@providia.test')$q$, o), '%no_send_claim%'), 'a released claim does not allow a mark';
  r := public.partners_claim_send(o, 'admin-two@providia.test');
  assert (r->>'ok')::boolean, 'after a release the message can be claimed again';

  -- send it; afterwards nothing can claim or mark it again
  r := public.partners_mark_dispatched(o, 'email', 'msg_1', 'admin-two@providia.test');
  assert (r->>'sent')::boolean and (select status = 'sent' and provider_message_id = 'msg_1' from public.growth_outreach where id = o), 'recorded as sent once';
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'email', 'msg_2', 'admin@providia.test')$q$, o), '%bad_transition%'), 'a second mark of a sent outreach is refused (it used to be a silent no-op after a second email)';
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'manual', null, 'admin@providia.test')$q$, o), '%bad_transition%'), 'a manual confirmation of an already sent outreach is refused';
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'export', null, 'admin@providia.test')$q$, o), '%bad_transition%'), 'an export of an already sent outreach is refused';
  r := public.partners_claim_send(o, 'admin-three@providia.test');
  assert not (r->>'ok')::boolean and r->>'reason' = 'not_planned', 'a sent outreach cannot be claimed again';
  assert (select provider_message_id = 'msg_1' from public.growth_outreach where id = o), 'the recorded message id was not overwritten';

  -- a closed outreach cannot be flipped back to sent through the mark (declined stays declined; it used to become 'sent' again)
  update public.growth_outreach set status = 'declined' where id = o;
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'manual', null, 'admin@providia.test')$q$, o), '%bad_transition%'), 'a declined outreach cannot be marked sent';
  assert (select status = 'declined' from public.growth_outreach where id = o), 'still declined';
  delete from public.partner_suppressions;

  -- a blocker found at claim time is reported (suppression added after approval)
  d := public.partners_draft_outreach(sb, c_sb, 'email', 'roadmap', 'roadmap', 'A roadmap widget', 'Hello once more.', 'admin@providia.test');
  o2 := (d->>'outreachId')::uuid;
  perform public.partners_approve_outreach(o2, 'admin@providia.test', d->>'contentHash');
  perform public.partners_add_suppression('contact', 'partnerships@sb.org', 'asked not to be contacted', 'admin@providia.test');
  r := public.partners_claim_send(o2, 'admin@providia.test');
  assert not (r->>'ok')::boolean and r->>'reason' = 'partner_suppressed' and not exists (select 1 from public.partner_outreach_send_claims where outreach_id = o2), 'a suppressed contact cannot be claimed and no claim row is left';
end $$;

-- the claim table is not reachable from a client
do $$
begin
  assert not has_table_privilege('anon', 'public.partner_outreach_send_claims', 'select') and not has_table_privilege('authenticated', 'public.partner_outreach_send_claims', 'select'), 'claims are not client readable';
  assert (select relrowsecurity from pg_class where oid = 'public.partner_outreach_send_claims'::regclass), 'RLS enabled on the claim table';
  assert not has_function_privilege('anon', 'public.partners_claim_send(uuid, text)', 'execute') and not has_function_privilege('authenticated', 'public.partners_claim_send(uuid, text)', 'execute'), 'claim function is service_role only';
  assert has_function_privilege('service_role', 'public.partners_claim_send(uuid, text)', 'execute'), 'service_role may call it';
end $$;

rollback;
