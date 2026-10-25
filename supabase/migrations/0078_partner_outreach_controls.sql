-- M24 institutional distribution: partner targeting and outreach controls. EXTENDS growth_partners / growth_outreach (0067);
-- it does not create a second partner or outreach table.
--
-- The rules live in the database so no caller, including the growth operator and any automation, can route around them:
--   1. VERIFIED targets only. A partner is a provider from the source network (opportunity_providers). Outreach may be addressed only to
--      a recorded provider_contacts row whose purpose is 'partnership' and whose address or form sits under a VERIFIED provider domain
--      (provider_domains.verification_state = 'verified', an editorial decision). Never a guessed address, never a bought list.
--   2. Human approval before any send. Moving an outreach out of 'planned' (to 'sent') needs approval_state = 'approved' for the EXACT
--      content (approved_hash = content_hash). Editing the text after approval silently withdraws the approval. The approval columns can
--      be written only by the human-approval function; the growth operator role is refused if it tries.
--   3. One open outreach per partner and topic (partial unique index), plus a cool-down: no new outreach to a partner within
--      partner_outreach_cooldown_days of the last one sent, whatever the topic.
--   4. Suppression list: a provider, a domain or a single contact can be suppressed; nothing may be drafted, approved or sent to them.
--      A partner that declines is suppressed automatically.
--   5. The system may only ever move 'planned' -> 'sent'. Dry runs and exports change nothing.
--
-- Rollback: drop trigger growth_outreach_gate / growth_outreach_after on growth_outreach; drop functions partners_* below (partners_provider_blockers, partners_outreach_blockers, partners_eligible_targets, ...); drop table
--   partner_suppressions; alter table growth_outreach drop the added columns; alter table growth_partners drop column provider_id;
--   delete from private.settings where key = 'partner_outreach_cooldown_days'.

insert into private.settings (key, value) values ('partner_outreach_cooldown_days', '45'::jsonb) on conflict (key) do nothing;

alter table public.growth_partners
  add column if not exists provider_id text references public.opportunity_providers (id) on update cascade on delete restrict;
create unique index if not exists growth_partners_one_per_provider on public.growth_partners (provider_id) where provider_id is not null;

alter table public.growth_outreach
  add column if not exists topic text,
  add column if not exists utility text check (utility is null or utility in ('opportunity_feed', 'funding_intelligence', 'readiness_resources', 'roadmap')),
  add column if not exists contact_id bigint references public.provider_contacts (id) on delete restrict,
  add column if not exists subject text check (subject is null or length(subject) between 1 and 200),
  add column if not exists body text check (body is null or length(body) between 1 and 6000),
  add column if not exists content_hash text,
  add column if not exists approval_state text not null default 'draft' check (approval_state in ('draft', 'approved', 'rejected')),
  add column if not exists approved_by text,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_hash text,
  add column if not exists dispatch text check (dispatch is null or dispatch in ('export', 'email', 'manual')),
  add column if not exists exported_at timestamptz,
  add column if not exists provider_message_id text;
update public.growth_outreach set topic = 'legacy-' || id::text where topic is null;
alter table public.growth_outreach alter column topic set not null, alter column topic set default 'general';
alter table public.growth_outreach add constraint growth_outreach_topic_shape check (topic ~ '^[a-z0-9][a-z0-9_-]{0,79}$');
alter table public.growth_outreach add constraint growth_outreach_approved_complete check (
  approval_state <> 'approved' or (nullif(btrim(approved_by), '') is not null and approved_at is not null and approved_hash is not null)
);
create index if not exists growth_outreach_contact on public.growth_outreach (contact_id) where contact_id is not null;
create unique index if not exists growth_outreach_one_open on public.growth_outreach (partner_id, topic) where status in ('planned', 'sent');

create table public.partner_suppressions (
  id bigint generated always as identity primary key,
  scope text not null check (scope in ('provider', 'domain', 'contact')),
  value text not null check (value = lower(value) and length(value) between 1 and 254),
  reason text not null check (length(btrim(reason)) > 0 and length(reason) <= 300),
  added_by text not null check (length(btrim(added_by)) > 0),
  added_at timestamptz not null default now(),
  unique (scope, value)
);
alter table public.partner_suppressions enable row level security;
revoke all on table public.partner_suppressions from public, anon, authenticated;

-- ───────────────────────── blockers (definer: reads provider tables and settings the operator role cannot) ─────────────────────────
-- Returns 'ok' or the first blocker code. Pure read. Keyed by provider so it also answers for providers that are not partners yet.
create or replace function public.partners_provider_blockers(p_provider text, p_contact bigint, p_channel text, p_partner uuid, p_except uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c public.provider_contacts%rowtype; v_host text; v_cool int;
begin
  if p_provider is null then return 'no_provider'; end if;
  if not exists (select 1 from public.provider_domains where provider_id = p_provider and verification_state = 'verified') then return 'provider_unverified'; end if;
  if p_contact is null then return 'no_contact'; end if;
  select * into c from public.provider_contacts where id = p_contact;
  if not found or c.provider_id <> p_provider then return 'contact_not_provider'; end if;
  if c.purpose <> 'partnership' then return 'contact_wrong_purpose'; end if;
  if (p_channel = 'email' and c.kind <> 'email') or (p_channel = 'form' and c.kind <> 'form_url') or (p_channel = 'call' and c.kind <> 'phone') then return 'contact_channel_mismatch'; end if;
  if c.kind = 'email' then v_host := lower(split_part(c.value, '@', 2));
  elsif c.kind = 'form_url' then v_host := lower(substring(c.value from '^https://([^/:?#]+)'));
  end if;
  if c.kind in ('email', 'form_url') and not exists (
    select 1 from public.provider_domains d where d.provider_id = p_provider and d.verification_state = 'verified' and (v_host = d.domain or v_host like '%.' || d.domain)
  ) then return 'contact_domain_unverified'; end if;
  if exists (select 1 from public.partner_suppressions s where (s.scope = 'provider' and s.value = lower(p_provider))
        or (s.scope = 'contact' and s.value = lower(c.value))
        or (s.scope = 'domain' and v_host is not null and (v_host = s.value or v_host like '%.' || s.value))) then return 'partner_suppressed'; end if;
  v_cool := coalesce((select (value)::int from private.settings where key = 'partner_outreach_cooldown_days'), 45);
  if p_partner is not null and exists (select 1 from public.growth_outreach o where o.partner_id = p_partner and (p_except is null or o.id <> p_except) and o.sent_at is not null and o.sent_at > now() - make_interval(days => v_cool)) then return 'cooldown_active'; end if;
  return 'ok';
end $$;
revoke all on function public.partners_provider_blockers(text, bigint, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.partners_provider_blockers(text, bigint, text, uuid, uuid) to service_role;

create or replace function public.partners_outreach_blockers(p_partner uuid, p_contact bigint, p_channel text, p_except uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select public.partners_provider_blockers((select provider_id from public.growth_partners where id = p_partner), p_contact, p_channel, p_partner, p_except)
$$;
revoke all on function public.partners_outreach_blockers(uuid, bigint, text, uuid) from public, anon, authenticated;
grant execute on function public.partners_outreach_blockers(uuid, bigint, text, uuid) to service_role, growth_owner;

-- ───────────────────────── the gate ─────────────────────────
-- Invoker trigger (so current_user tells us whether the growth operator role is the one writing).
create or replace function public.growth_outreach_gate() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare v_block text; v_leaving boolean; v_approving boolean;
begin
  if current_user = 'growth_owner' then
    if (tg_op = 'INSERT' and (new.approval_state <> 'draft' or new.approved_by is not null or new.approved_at is not null or new.approved_hash is not null or new.dispatch is not null or new.exported_at is not null or new.provider_message_id is not null))
       or (tg_op = 'UPDATE' and (new.approval_state is distinct from old.approval_state or new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at
            or new.approved_hash is distinct from old.approved_hash or new.dispatch is distinct from old.dispatch or new.exported_at is distinct from old.exported_at
            or new.provider_message_id is distinct from old.provider_message_id)) then
      raise exception 'growth:approval_is_human_only' using errcode = 'P0001';
    end if;
  end if;

  new.content_hash := case when new.body is null then null else encode(sha256(convert_to(coalesce(new.subject, '') || E'\n' || new.body, 'UTF8')), 'hex') end;
  -- Editing the text after approval withdraws the approval: what was approved is exactly what is sent, or nothing.
  if new.approval_state = 'approved' and new.approved_hash is distinct from new.content_hash and new.status = 'planned' then
    new.approval_state := 'draft'; new.approved_by := null; new.approved_at := null; new.approved_hash := null;
  end if;

  if new.sent_at is not null and new.status = 'planned' then raise exception 'growth:sent_without_status' using errcode = 'P0001'; end if;

  if tg_op = 'INSERT' and new.status = 'planned' and exists (select 1 from public.growth_outreach o where o.partner_id = new.partner_id and o.topic = new.topic and o.status in ('planned', 'sent')) then
    raise exception 'growth:outreach_already_open' using errcode = 'P0001';
  end if;

  v_leaving := (tg_op = 'INSERT' and new.status <> 'planned') or (tg_op = 'UPDATE' and old.status = 'planned' and new.status <> 'planned');
  v_approving := new.approval_state = 'approved' and (tg_op = 'INSERT' or old.approval_state <> 'approved');

  if v_leaving and new.approval_state = 'rejected' and new.status = 'no_response' and new.sent_at is null then
    -- an internal rejection closes the draft; nothing is sent, so there is nothing to gate
    new.updated_at := now();
    return new;
  end if;
  if v_leaving then
    if new.status <> 'sent' then raise exception 'growth:bad_transition' using errcode = 'P0001'; end if;
    if new.approval_state <> 'approved' or new.approved_hash is null or new.approved_hash is distinct from new.content_hash then raise exception 'growth:outreach_not_approved' using errcode = 'P0001'; end if;
  end if;
  if v_leaving or v_approving or (tg_op = 'INSERT' and new.status = 'planned' and new.contact_id is not null) then
    v_block := public.partners_outreach_blockers(new.partner_id, new.contact_id, new.channel, case when tg_op = 'UPDATE' then new.id else null end);
    if v_block <> 'ok' then raise exception 'growth:%', v_block using errcode = 'P0001'; end if;
  end if;
  if v_approving and (new.subject is null or new.body is null or new.utility is null) then raise exception 'growth:outreach_incomplete' using errcode = 'P0001'; end if;
  if v_leaving then new.sent_at := coalesce(new.sent_at, now()); end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.growth_outreach_gate() from public, anon, authenticated;
grant execute on function public.growth_outreach_gate() to growth_owner, service_role;
create trigger growth_outreach_gate before insert or update on public.growth_outreach for each row execute function public.growth_outreach_gate();

-- A partner that declines is suppressed automatically (definer: the operator role cannot write the suppression list itself).
create or replace function public.growth_outreach_after() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_provider text;
begin
  if new.status = 'declined' and (tg_op = 'INSERT' or old.status <> 'declined') then
    select provider_id into v_provider from public.growth_partners where id = new.partner_id;
    if v_provider is not null then
      insert into public.partner_suppressions (scope, value, reason, added_by) values ('provider', lower(v_provider), 'partner declined', 'system') on conflict do nothing;
    end if;
    update public.growth_partners set status = 'declined', updated_at = now() where id = new.partner_id and status <> 'declined';
  end if;
  return null;
end $$;
revoke all on function public.growth_outreach_after() from public, anon, authenticated;
create trigger growth_outreach_after after insert or update on public.growth_outreach for each row execute function public.growth_outreach_after();

-- ───────────────────────── human-facing functions (service_role only; the server checks the admin first) ─────────────────────────
create or replace function public.partners_ensure_partner(p_provider text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.opportunity_providers%rowtype; v_id uuid;
begin
  select * into p from public.opportunity_providers where id = p_provider;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  select id into v_id from public.growth_partners where provider_id = p.id;
  if v_id is not null then return v_id; end if;
  insert into public.growth_partners (slug, name, kind, provider_id, public_url)
  values (left(p.slug, 80), left(p.name, 200), 'other', p.id, case when p.website_url ~ '^https://' then p.website_url else null end)
  on conflict (slug) do update set provider_id = coalesce(public.growth_partners.provider_id, excluded.provider_id) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.partners_ensure_partner(text) from public, anon, authenticated;
grant execute on function public.partners_ensure_partner(text) to service_role;

-- Providers that may be approached today: verified domain, a partnership contact under it, not suppressed, not in cool-down, nothing open.
create or replace function public.partners_eligible_targets(p_limit int default 50) returns table (provider_id text, provider_slug text, provider_name text, contact_id bigint, contact_kind text, partner_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select pr.id, pr.slug, pr.name, c.id, c.kind, gp.id
  from public.opportunity_providers pr
  join public.provider_contacts c on c.provider_id = pr.id and c.purpose = 'partnership'
  left join public.growth_partners gp on gp.provider_id = pr.id
  where public.partners_provider_blockers(pr.id, c.id, case c.kind when 'email' then 'email' when 'form_url' then 'form' else 'call' end, gp.id, null) = 'ok'
    and not exists (select 1 from public.growth_outreach o join public.growth_partners p2 on p2.id = o.partner_id where p2.provider_id = pr.id and o.status in ('planned', 'sent'))
  order by pr.name limit least(greatest(p_limit, 1), 200)
$$;
revoke all on function public.partners_eligible_targets(int) from public, anon, authenticated;
grant execute on function public.partners_eligible_targets(int) to service_role;

create or replace function public.partners_draft_outreach(p_partner uuid, p_contact bigint, p_channel text, p_topic text, p_utility text, p_subject text, p_body text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_key text := 'ptr-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  insert into public.growth_outreach (partner_id, outreach_key, channel, status, topic, utility, contact_id, subject, body, summary)
  values (p_partner, v_key, p_channel, 'planned', p_topic, p_utility, p_contact, p_subject, p_body, left('drafted by ' || p_actor, 2000)) returning id into v_id;
  return jsonb_build_object('outreachId', v_id, 'contentHash', (select content_hash from public.growth_outreach where id = v_id));
end $$;
revoke all on function public.partners_draft_outreach(uuid, bigint, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.partners_draft_outreach(uuid, bigint, text, text, text, text, text, text) to service_role;

-- A human approves the EXACT content they were shown (p_hash). If the text changed meanwhile, nothing is approved.
create or replace function public.partners_approve_outreach(p_outreach uuid, p_actor text, p_hash text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.growth_outreach%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into o from public.growth_outreach where id = p_outreach for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if o.status <> 'planned' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  if o.content_hash is null or p_hash is distinct from o.content_hash then raise exception 'partners:content_changed' using errcode = 'P0001'; end if;
  update public.growth_outreach set approval_state = 'approved', approved_by = p_actor, approved_at = now(), approved_hash = o.content_hash where id = p_outreach;
  return jsonb_build_object('outreachId', p_outreach, 'approvedHash', o.content_hash);
end $$;
revoke all on function public.partners_approve_outreach(uuid, text, text) from public, anon, authenticated;
grant execute on function public.partners_approve_outreach(uuid, text, text) to service_role;

create or replace function public.partners_reject_outreach(p_outreach uuid, p_actor text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  update public.growth_outreach set approval_state = 'rejected', approved_by = null, approved_at = null, approved_hash = null, status = case when status = 'planned' then 'no_response' else status end
   where id = p_outreach and status = 'planned';
end $$;
revoke all on function public.partners_reject_outreach(uuid, text) from public, anon, authenticated;
grant execute on function public.partners_reject_outreach(uuid, text) to service_role;

-- Records that an APPROVED message went out ('email' = sent by the system, 'manual' = a person confirms they sent it, 'export' = bundle produced, nothing sent).
create or replace function public.partners_mark_dispatched(p_outreach uuid, p_mode text, p_message_id text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.growth_outreach%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  if p_mode not in ('export', 'email', 'manual') then raise exception 'partners:bad_mode' using errcode = 'P0001'; end if;
  select * into o from public.growth_outreach where id = p_outreach for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if p_mode = 'export' then
    if o.approval_state <> 'approved' then raise exception 'growth:outreach_not_approved' using errcode = 'P0001'; end if;
    update public.growth_outreach set dispatch = 'export', exported_at = now() where id = p_outreach;
    return jsonb_build_object('outreachId', p_outreach, 'status', o.status, 'sent', false);
  end if;
  update public.growth_outreach set status = 'sent', dispatch = p_mode, provider_message_id = left(p_message_id, 200), sent_at = now() where id = p_outreach;
  return jsonb_build_object('outreachId', p_outreach, 'status', 'sent', 'sent', true);
end $$;
revoke all on function public.partners_mark_dispatched(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.partners_mark_dispatched(uuid, text, text, text) to service_role;

create or replace function public.partners_add_suppression(p_scope text, p_value text, p_reason text, p_actor text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.partner_suppressions (scope, value, reason, added_by) values (p_scope, lower(btrim(p_value)), p_reason, p_actor) on conflict (scope, value) do nothing;
end $$;
revoke all on function public.partners_add_suppression(text, text, text, text) from public, anon, authenticated;
grant execute on function public.partners_add_suppression(text, text, text, text) to service_role;

-- The review queue: outreach with its partner, target and approval state. Admin-only (the server checks first).
create or replace function public.partners_outreach_queue(p_limit int default 100) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'partner', gp.name, 'providerId', gp.provider_id, 'topic', o.topic, 'utility', o.utility, 'channel', o.channel, 'status', o.status,
    'approvalState', o.approval_state, 'approvedBy', o.approved_by, 'contentHash', o.content_hash, 'subject', o.subject, 'body', o.body,
    'contact', (select c.value from public.provider_contacts c where c.id = o.contact_id), 'dispatch', o.dispatch, 'sentAt', o.sent_at, 'createdAt', o.created_at
  ) order by o.created_at desc), '[]'::jsonb)
  from (select * from public.growth_outreach order by created_at desc limit least(greatest(p_limit, 1), 500)) o join public.growth_partners gp on gp.id = o.partner_id
$$;
revoke all on function public.partners_outreach_queue(int) from public, anon, authenticated;
grant execute on function public.partners_outreach_queue(int) to service_role;

-- Pre-flight for a send: answers {ok:true, to, channel, subject, body} only when the message is approved for its exact text AND every blocker is clear
-- (verified target, not suppressed, outside the cool-down, nothing else open). The recipient is revealed only on ok, so a caller cannot read an address
-- for a message that may not go. Pure read; the database trigger repeats every check when the send is recorded.
create or replace function public.partners_send_preflight(p_outreach uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare o public.growth_outreach%rowtype; v_block text; v_to text;
begin
  select * into o from public.growth_outreach where id = p_outreach;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if o.status <> 'planned' then return jsonb_build_object('ok', false, 'reason', 'not_planned'); end if;
  if o.subject is null or o.body is null then return jsonb_build_object('ok', false, 'reason', 'incomplete'); end if;
  if o.approval_state <> 'approved' or o.approved_hash is null then return jsonb_build_object('ok', false, 'reason', 'not_approved'); end if;
  if o.approved_hash is distinct from o.content_hash then return jsonb_build_object('ok', false, 'reason', 'content_changed'); end if;
  v_block := public.partners_outreach_blockers(o.partner_id, o.contact_id, o.channel, o.id);
  if v_block <> 'ok' then return jsonb_build_object('ok', false, 'reason', v_block); end if;
  select value into v_to from public.provider_contacts where id = o.contact_id;
  return jsonb_build_object('ok', true, 'to', v_to, 'channel', o.channel, 'subject', o.subject, 'body', o.body, 'contentHash', o.content_hash);
end $$;
revoke all on function public.partners_send_preflight(uuid) from public, anon, authenticated;
grant execute on function public.partners_send_preflight(uuid) to service_role;
