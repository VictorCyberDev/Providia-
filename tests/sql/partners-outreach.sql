-- M24 partner outreach controls (0078): verified targets only, human approval of exact content, one open outreach per partner+topic,
-- cool-down, suppression, no send by the operator role. Run by scripts/rehearse-migrations.sh. Rolls back everything.
\set ON_ERROR_STOP on
begin;
update private.settings set value = 'false'::jsonb where key = 'outreach_requires_dossier'; -- these tests cover the controls that exist without a dossier; tests/sql/leads-qualification.sql covers the dossier gate

create function pg_temp.fails(p_sql text, p_pattern text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then return sqlerrm like p_pattern or sqlstate = p_pattern;
end $$;

-- A verified provider (domain pa.org, a partnership email under it), an unverified one, and a verified one with only off-domain contacts.
insert into public.opportunity_providers (id, slug, name, website_url) values
  ('provider:pa', 'pa', 'PA Foundation', 'https://pa.org'), ('provider:pb', 'pb', 'PB Trust', 'https://pb.org'), ('provider:pc', 'pc', 'PC Fund', 'https://pc.org');
insert into public.provider_domains (provider_id, domain, verification_state, verification_basis, verified_by, verified_at) values
  ('provider:pa', 'pa.org', 'verified', 'DNS TXT record and editorial review', 'editor@providia.test', now()),
  ('provider:pb', 'pb.org', 'unverified', null, null, null),
  ('provider:pc', 'pc.org', 'verified', 'editorial review of the official site', 'editor@providia.test', now());
insert into public.provider_contacts (provider_id, purpose, kind, value, obtained_via, source_url, obtained_by) values
  ('provider:pa', 'partnership', 'email', 'partnerships@pa.org', 'provider_website', 'https://pa.org/contact', 'editor@providia.test'),
  ('provider:pa', 'corrections', 'email', 'corrections@pa.org', 'provider_website', 'https://pa.org/contact', 'editor@providia.test'),
  ('provider:pa', 'partnership', 'form_url', 'https://forms.pa.org/partners', 'provider_website', 'https://pa.org/contact', 'editor@providia.test'),
  ('provider:pb', 'partnership', 'email', 'hello@pb.org', 'provider_website', 'https://pb.org/contact', 'editor@providia.test'),
  ('provider:pc', 'partnership', 'email', 'pc.fund@gmail.com', 'provider_website', 'https://pc.org/contact', 'editor@providia.test'),
  ('provider:pa', 'partnership', 'email', 'lookalike@pa.org.evil.example', 'provider_website', 'https://pa.org/contact', 'editor@providia.test');

do $$
declare
  pa uuid; pb uuid; pc uuid; c_ok bigint; c_corr bigint; c_form bigint; c_pb bigint; c_pc bigint; c_look bigint;
  d jsonb; o uuid; h text; h2 text; r jsonb; msg text;
begin
  select id into c_ok from public.provider_contacts where value = 'partnerships@pa.org';
  select id into c_corr from public.provider_contacts where value = 'corrections@pa.org';
  select id into c_form from public.provider_contacts where kind = 'form_url';
  select id into c_pb from public.provider_contacts where value = 'hello@pb.org';
  select id into c_pc from public.provider_contacts where value = 'pc.fund@gmail.com';
  select id into c_look from public.provider_contacts where value like 'lookalike%';
  pa := public.partners_ensure_partner('provider:pa'); pb := public.partners_ensure_partner('provider:pb'); pc := public.partners_ensure_partner('provider:pc');
  assert public.partners_ensure_partner('provider:pa') = pa, 'one partner per provider';
  assert (select provider_id = 'provider:pa' from public.growth_partners where id = pa), 'partner is the source-network provider';

  -- ── only verified targets ──
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'feed', 'opportunity_feed', 'Subject', 'Body', 'admin@x')$q$, pb, c_pb), '%provider_unverified%'), 'unverified provider refused';
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'feed', 'opportunity_feed', 'Subject', 'Body', 'admin@x')$q$, pc, c_pc), '%contact_domain_unverified%'), 'a contact outside the verified domain refused';
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'feed', 'opportunity_feed', 'Subject', 'Body', 'admin@x')$q$, pa, c_look), '%contact_domain_unverified%'), 'a lookalike domain (pa.org.evil.example) is not pa.org';
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'feed', 'opportunity_feed', 'Subject', 'Body', 'admin@x')$q$, pa, c_corr), '%contact_wrong_purpose%'), 'a corrections contact is not a partnership contact';
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'feed', 'opportunity_feed', 'Subject', 'Body', 'admin@x')$q$, pa, c_form), '%contact_channel_mismatch%'), 'email outreach needs an email contact';
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'feed', 'opportunity_feed', 'Subject', 'Body', 'admin@x')$q$, pa, c_pb), '%contact_not_provider%'), 'another provider''s contact refused';
  assert (select count(*) from public.partners_eligible_targets(50) where provider_id = 'provider:pa') >= 1 and not exists (select 1 from public.partners_eligible_targets(50) where provider_id in ('provider:pb', 'provider:pc')), 'eligible targets are verified providers with a verified-domain contact only';

  -- ── a good draft ──
  d := public.partners_draft_outreach(pa, c_ok, 'email', 'opportunity-feed', 'opportunity_feed', 'A free feed of verified opportunities', 'Hello. Here is a free, embeddable feed of verified opportunities.', 'admin@providia.test');
  o := (d->>'outreachId')::uuid; h := d->>'contentHash';
  assert h ~ '^[a-f0-9]{64}$', 'content hash';
  assert (select status = 'planned' and approval_state = 'draft' and sent_at is null from public.growth_outreach where id = o), 'drafts start planned and unapproved';

  -- ── never send unapproved ──
  assert pg_temp.fails(format($q$update public.growth_outreach set status = 'sent' where id = %L$q$, o), '%outreach_not_approved%'), 'direct update to sent refused';
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'email', 'm1', 'admin@providia.test')$q$, o), '%outreach_not_approved%'), 'dispatch of an unapproved message refused';
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'export', null, 'admin@providia.test')$q$, o), '%outreach_not_approved%'), 'even an export needs approval';
  assert pg_temp.fails(format($q$select public.growth_api_record_outreach('key-op-000001', jsonb_build_object('partner_slug', (select slug from public.growth_partners where id = %L), 'outreach_key', (select outreach_key from public.growth_outreach where id = %L), 'channel', 'email', 'status', 'sent'))$q$, pa, o), '%outreach_not_approved%'), 'the growth operator verb cannot record an unapproved send';
  assert pg_temp.fails(format($q$update public.growth_outreach set sent_at = now() where id = %L$q$, o), '%sent_without_status%'), 'a sent timestamp without a sent status refused';
  -- approval must name the exact content
  assert pg_temp.fails(format($q$select public.partners_approve_outreach(%L, 'admin@providia.test', %L)$q$, o, repeat('0', 64)), '%content_changed%'), 'approving a hash other than the current text refused';
  assert pg_temp.fails(format($q$select public.partners_approve_outreach(%L, '', %L)$q$, o, h), '%actor_required%'), 'approval needs a named human';

  -- the growth operator role cannot approve or mark dispatched, whatever it tries
  set local role growth_owner;
  assert pg_temp.fails(format($q$update public.growth_outreach set approval_state = 'approved', approved_by = 'bot', approved_at = now(), approved_hash = %L where id = %L$q$, h, o), '%approval_is_human_only%'), 'operator role cannot approve';
  assert pg_temp.fails(format($q$update public.growth_outreach set dispatch = 'email' where id = %L$q$, o), '%approval_is_human_only%'), 'operator role cannot set dispatch';
  assert pg_temp.fails(format($q$update public.growth_outreach set status = 'sent', sent_at = now() where id = %L$q$, o), '%outreach_not_approved%'), 'operator role cannot send';
  reset role;

  r := public.partners_approve_outreach(o, 'admin@providia.test', h);
  assert (select approval_state = 'approved' and approved_by = 'admin@providia.test' and approved_hash = h from public.growth_outreach where id = o), 'human approval recorded';

  -- editing after approval withdraws it
  update public.growth_outreach set body = body || ' We also offer a roadmap widget.' where id = o;
  assert (select approval_state = 'draft' and approved_hash is null and approved_by is null and content_hash <> h from public.growth_outreach where id = o), 'editing the text withdraws the approval';
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'email', 'm1', 'admin@providia.test')$q$, o), '%outreach_not_approved%'), 'edited text cannot go out on the old approval';
  h2 := (select content_hash from public.growth_outreach where id = o);
  perform public.partners_approve_outreach(o, 'admin@providia.test', h2);

  -- export / dry run changes nothing about sending
  r := public.partners_mark_dispatched(o, 'export', null, 'admin@providia.test');
  assert not (r->>'sent')::boolean and (select status = 'planned' and sent_at is null and exported_at is not null from public.growth_outreach where id = o), 'export does not mark sent';

  -- ── one open outreach per partner + topic ──
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'opportunity-feed', 'funding_intelligence', 'Another', 'Body', 'admin@x')$q$, pa, c_ok), '%outreach_already_open%'), 'second open outreach on the same topic refused';
  assert pg_temp.fails(format($q$insert into public.growth_outreach (partner_id, outreach_key, channel, topic) values (%L, 'dup-direct', 'email', 'opportunity-feed')$q$, pa), '%outreach_already_open%'), 'also for a direct insert (the operator path)';

  -- ── send (system email path, after approval) ──
  -- (PUB-01) a live send holds the exclusive claim first; see tests/sql/security-public-outreach.sql for the race and the replay checks
  assert (public.partners_claim_send(o, 'admin@providia.test')->>'ok')::boolean, 'the claim is granted for an approved, clear message';
  r := public.partners_mark_dispatched(o, 'email', 'msg_123', 'admin@providia.test');
  assert (r->>'sent')::boolean and (select status = 'sent' and sent_at is not null and dispatch = 'email' and provider_message_id = 'msg_123' from public.growth_outreach where id = o), 'approved message marked sent';

  -- ── cool-down: nothing else to this partner for 45 days, whatever the topic ──
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'roadmap', 'roadmap', 'A roadmap widget', 'Body', 'admin@providia.test')$q$, pa, c_ok), '%cooldown_active%'), 'a second message inside the cool-down is refused, whatever the topic';
  assert (select count(*) from public.partners_eligible_targets(50) where provider_id = 'provider:pa') = 0, 'a partner in cool-down is not an eligible target';
  update public.growth_outreach set sent_at = now() - interval '60 days' where id = o;
  d := public.partners_draft_outreach(pa, c_ok, 'email', 'roadmap', 'roadmap', 'A roadmap widget', 'Body', 'admin@providia.test');
  perform public.partners_approve_outreach((d->>'outreachId')::uuid, 'admin@providia.test', d->>'contentHash');
  update public.growth_outreach set status = 'no_response' where id = o;
  assert (select approval_state = 'approved' from public.growth_outreach where id = (d->>'outreachId')::uuid), 'after the cool-down it can be approved';

  -- ── suppression ──
  perform public.partners_add_suppression('domain', 'PA.org', 'asked not to be contacted', 'admin@providia.test');
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'email', 'm2', 'admin@providia.test')$q$, d->>'outreachId'), '%partner_suppressed%'), 'a suppressed domain blocks even an approved message';
  assert pg_temp.fails(format($q$select public.partners_draft_outreach(%L, %s, 'email', 'new-topic', 'opportunity_feed', 'S', 'B', 'admin@x')$q$, pa, c_ok), '%partner_suppressed%'), 'nothing can be drafted for a suppressed domain';
  assert pg_temp.fails($q$select public.partners_add_suppression('nonsense', 'x', 'r', 'a')$q$, '23514'), 'suppression scope is constrained';
  delete from public.partner_suppressions;

  -- a decline suppresses the provider automatically
  update public.growth_outreach set status = 'declined' where id = o;
  assert exists (select 1 from public.partner_suppressions where scope = 'provider' and value = 'provider:pa'), 'decline adds the provider to the suppression list';
  assert (select status = 'declined' from public.growth_partners where id = pa), 'partner marked declined';
  assert pg_temp.fails(format($q$select public.partners_mark_dispatched(%L, 'email', 'm3', 'admin@providia.test')$q$, d->>'outreachId'), '%partner_suppressed%'), 'nothing goes to a partner that declined';

  -- ── rejection closes a draft without sending ──
  declare e jsonb; begin
    select id into c_ok from public.provider_contacts where value = 'partnerships@pa.org';
    delete from public.partner_suppressions;
    delete from public.growth_outreach where partner_id = pa;
    e := public.partners_draft_outreach(pa, c_ok, 'email', 'reject-me', 'opportunity_feed', 'S', 'B', 'admin@providia.test');
    perform public.partners_reject_outreach((e->>'outreachId')::uuid, 'admin@providia.test');
    assert (select status = 'no_response' and approval_state = 'rejected' and sent_at is null from public.growth_outreach where id = (e->>'outreachId')::uuid), 'rejected draft closed, never sent';
  end;
end $$;

-- ── the operator can still plan outreach and keep notes (no contact needed to plan), but never send ──
do $$
declare r jsonb;
begin
  perform public.growth_api_upsert_partner('key-pa-000099', '{"slug":"uni-note","name":"Uni Note","kind":"university"}');
  r := public.growth_api_record_outreach('key-ou-000099', '{"partner_slug":"uni-note","outreach_key":"note-1","channel":"email","status":"planned"}');
  assert r ? 'outreachId', 'planning without a contact is allowed (a note, not a message)';
  assert pg_temp.fails($q$select public.growth_api_record_outreach('key-ou-000098', '{"partner_slug":"uni-note","outreach_key":"note-1","channel":"email","status":"sent"}')$q$, '%outreach_not_approved%'), 'but it can never be recorded as sent without approval';
  assert pg_temp.fails($q$select public.partners_approve_outreach((select id from public.growth_outreach where outreach_key = 'note-1'), 'admin@providia.test', 'x')$q$, '%content_changed%'), 'a note with no text cannot be approved';
end $$;

-- ── RLS ──
do $$
begin
  set local role authenticated;
  assert pg_temp.fails('select count(*) from public.partner_suppressions', '42501'), 'suppression list is not client readable';
  assert pg_temp.fails('select public.partners_approve_outreach(gen_random_uuid(), ''x'', ''y'')', '42501'), 'approval function is not client callable';
  assert pg_temp.fails('select * from public.partners_eligible_targets(5)', '42501'), 'target list is not client callable';
  reset role;
  set local role anon;
  assert pg_temp.fails('select public.partners_mark_dispatched(gen_random_uuid(), ''email'', null, ''x'')', '42501'), 'anon cannot dispatch';
  reset role;
end $$;

rollback;
