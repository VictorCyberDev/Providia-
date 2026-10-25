-- Functional tests for the provider network and correction workflow (0040, 0043). Run by scripts/rehearse-migrations.sh.
-- Stops at the first violated expectation. Rolls back everything.
\set ON_ERROR_STOP on
begin;

insert into public.opportunity_providers (id, slug, name) values ('provider:pa', 'pa', 'PA'), ('provider:pb', 'pb', 'PB');
insert into public.opportunity_programmes (id, provider_id, slug, name) values ('programme:pa:p', 'provider:pa', 'p', 'P');
insert into public.opportunity_cycles (id, programme_id, cycle_key, legacy_slug, title, official_url, deadline)
values ('cycle:pa-1', 'programme:pa:p', '1', 'pa-1', 'PA 1', 'https://apply.pa.org/call', current_date + 20);

create function pg_temp.fails(sql text, pattern text) returns boolean language plpgsql as $$
begin execute sql; return false;
exception when others then return sqlerrm like pattern; end $$;

do $$
declare dpa bigint; dpb bigint; sid bigint; cid bigint; corr bigint; flag bigint; r jsonb;
begin
  -- domains: normalised, validated, unverified at first
  dpa := public.source_register_provider_domain('provider:pa', 'WWW.PA.org', 'primary', 'collector');
  assert (select domain from public.provider_domains where id = dpa) = 'pa.org', 'domain normalised (case, www)';
  assert (select verification_state from public.provider_domains where id = dpa) = 'unverified', 'new domain is unverified';
  assert public.source_register_provider_domain('provider:pa', 'pa.org', 'primary', 'collector') = dpa, 'registering twice is idempotent';
  assert pg_temp.fails($q$select public.source_register_provider_domain('provider:pa', 'https://pa.org/x', 'primary', 'collector')$q$, '%provider_domains_domain_shape%'), 'URL is not a domain';
  assert pg_temp.fails($q$select public.source_register_provider_domain('provider:pa', '127.0.0.1', 'primary', 'collector')$q$, '%provider_domains_domain_shape%'), 'IP is not a domain';
  assert pg_temp.fails($q$select public.source_register_provider_domain('provider:missing', 'x.org', 'primary', 'collector')$q$, '%Unknown provider%'), 'unknown provider';
  assert pg_temp.fails($q$select public.source_register_provider_domain('provider:pa', 'x.org', 'primary', '')$q$, '%actor%'), 'actor required';

  -- verification is editorial: actor and basis required; one verified owner per domain
  assert pg_temp.fails($q$select public.source_set_domain_verification(1, 'verified', 'editor:a', '')$q$, '%basis%'), 'basis required';
  assert pg_temp.fails($q$select public.source_set_domain_verification(1, 'verified', null, 'looked')$q$, '%actor%'), 'actor required to verify';
  perform public.source_set_domain_verification(dpa, 'verified', 'editor:a', 'Domain is linked from the provider''s official LinkedIn and the national register');
  assert (select verification_state = 'verified' and verified_by = 'editor:a' and verified_at is not null from public.provider_domains where id = dpa), 'verified with actor';
  dpb := public.source_register_provider_domain('provider:pb', 'pa.org', 'primary', 'collector');
  assert pg_temp.fails(format($q$select public.source_set_domain_verification(%s, 'verified', 'editor:a', 'claim')$q$, dpb), '%one_verified_owner%'), 'two providers cannot both verify one domain';
  assert pg_temp.fails($q$update public.provider_domains set domain = 'other.org'$q$, '%immutable%'), 'domain identity immutable';

  -- sources and ownership: owner needs a verified domain that the source host sits under
  r := public.source_record_recheck('cycle:pa-1', 'https://apply.pa.org/call', 'https://apply.pa.org/call', repeat('a', 64), 200, true, null, 'none', 'healthy', '[]', '[]', '{}', 'facts-1');
  sid := (r->>'sourceId')::bigint;
  perform public.source_set_ownership(sid, 'provider:pa', 'owner', 'editor:a', 'host is under the verified domain pa.org');
  assert (select relation = 'owner' and domain_id = dpa from public.source_ownership where source_id = sid), 'owner linked to the verified domain';
  assert pg_temp.fails(format($q$select public.source_set_ownership(%s, 'provider:pb', 'owner', 'editor:a', 'try')$q$, sid), '%verified domain%'), 'provider without a verified domain cannot own the source';
  perform public.source_set_ownership(sid, 'provider:pb', 'aggregator', 'editor:a', 'republishes the call');
  assert (select relation from public.source_ownership where source_id = sid) = 'aggregator', 'non-owner relations do not need a domain';
  assert pg_temp.fails(format($q$select public.source_set_ownership(%s, 'provider:pa', 'owner', 'editor:a', '')$q$, sid), '%basis%'), 'basis required';
  perform public.source_set_programme_role('provider:pa', 'programme:pa:p', 'administrator', sid, 'editor:a', 'named as administrator on the call page');
  assert (select count(*) from public.source_programme_roles where programme_id = 'programme:pa:p') = 1, 'programme role recorded';
  assert pg_temp.fails($q$select public.source_set_programme_role('provider:pa', 'programme:pa:p', 'sponsor', null, 'editor:a', 'x')$q$, '%source_programme_roles_role%'), 'role vocabulary enforced';

  -- contacts: only where legitimately obtained, and the origin is recorded
  cid := public.source_add_provider_contact('provider:pa', 'corrections', 'email', 'corrections@pa.org', 'provider_website', 'https://pa.org/contact', 'editor:a');
  assert cid is not null, 'contact with a source URL accepted';
  assert pg_temp.fails($q$select public.source_add_provider_contact('provider:pa', 'corrections', 'email', 'x@pa.org', 'provider_website', null, 'editor:a')$q$, '%source_required%'), 'scraped contact must say where it came from';
  assert pg_temp.fails($q$select public.source_add_provider_contact('provider:pa', 'corrections', 'email', 'x@pa.org', 'purchased_list', 'https://x.org', 'editor:a')$q$, '%provider_contacts_via%'), 'bought lists are not an allowed origin';
  assert pg_temp.fails($q$select public.source_add_provider_contact('provider:pa', 'corrections', 'email', 'not-an-email', 'provider_website', 'https://pa.org/c', 'editor:a')$q$, '%value_shape%'), 'email shape';

  -- corrections: a claim, never a fact
  corr := public.source_submit_correction('provider:pa', 'cycle:pa-1', 'deadline', to_jsonb((current_date + 40)::text), 'https://pa.org/news/extension', cid, 'Deadline extended');
  assert (select state from public.source_corrections where id = corr) = 'submitted', 'submitted';
  assert (select deadline from public.opportunity_cycles where id = 'cycle:pa-1') = current_date + 20, 'a submitted correction changes no fact';
  assert (select count(*) from public.source_fact_flags where cycle_id = 'cycle:pa-1') = 0, 'a bare claim flags nothing (anyone can claim)';
  assert pg_temp.fails($q$select public.source_submit_correction('provider:pb', 'cycle:pa-1', 'deadline', '"x"', null, null, null)$q$, '%does not belong%'), 'cycle must belong to the provider';
  assert pg_temp.fails($q$select public.source_submit_correction('provider:pa', 'cycle:pa-1', 'deadline', '"x"', 'http://insecure.org', null, null)$q$, '%evidence_url%'), 'evidence must be https';
  assert pg_temp.fails($q$select public.source_submit_correction('provider:pa', 'cycle:pa-1', 'colour', '"x"', null, null, null)$q$, '%source_corrections_fact%'), 'fact key vocabulary';
  assert pg_temp.fails(format($q$select public.source_review_correction(%s, 'accepted', 'editor:a', 'ok')$q$, corr), '%invalid correction transition%'), 'cannot accept before review';
  perform public.source_review_correction(corr, 'under_review', 'editor:a', null);
  assert pg_temp.fails(format($q$select public.source_review_correction(%s, 'accepted', 'editor:a', '')$q$, corr), '%needs a note%'), 'decision needs a note';
  flag := public.source_review_correction(corr, 'accepted', 'editor:a', 'Extension confirmed on the official news page');
  assert flag is not null and (select fact_key = 'deadline' and flag_state = 'open' from public.source_fact_flags where id = flag), 'accepted correction flags only that fact for evidence review';
  assert (select deadline from public.opportunity_cycles where id = 'cycle:pa-1') = current_date + 20, 'accepting a correction still edits no fact';
  assert (select count(*) from public.opportunity_fact_evidence) = 0, 'and writes no evidence';
  assert pg_temp.fails(format($q$select public.source_review_correction(%s, 'rejected', 'editor:a', 'late')$q$, corr), '%invalid correction transition%'), 'a decided correction cannot change';
  assert pg_temp.fails($q$update public.source_corrections set claimed_value = '"y"'$q$, '%immutable%'), 'claim immutable';

  -- flags: clearing is accountable and the only change allowed
  assert pg_temp.fails(format($q$select public.source_clear_fact_flag(%s, 'editor:a', '')$q$, flag), '%actor and a note%'), 'note required';
  perform public.source_clear_fact_flag(flag, 'editor:a', 'Evidence recorded through the M3 gate');
  assert (select flag_state = 'cleared' and cleared_by = 'editor:a' from public.source_fact_flags where id = flag), 'cleared with actor';
  assert pg_temp.fails(format($q$select public.source_clear_fact_flag(%s, 'editor:a', 'again')$q$, flag), '%only be cleared once%'), 'cannot clear twice';

  -- audit log: every action recorded, append-only
  assert (select count(*) from public.source_audit_log) >= 8, 'actions audited';
  assert pg_temp.fails($q$delete from public.source_audit_log$q$, '%append-only%'), 'audit log append-only';
end $$;

set local role anon;
do $$ begin
  begin perform public.source_register_provider_domain('provider:pa', 'z.org', 'primary', 'x'); raise exception 'anon registered a domain';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.provider_contacts; raise exception 'anon read contacts';
  exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
do $$ begin
  begin perform public.source_set_domain_verification(1, 'verified', 'me', 'trust me'); raise exception 'authenticated verified a domain';
  exception when insufficient_privilege then null; end;
  begin perform public.source_submit_correction('provider:pa', null, 'deadline', '"x"', null, null, null); raise exception 'authenticated submitted a correction directly';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'source-provider: all expectations held' as result;
