-- Security review (public surfaces), finding PUB-01: partner outreach could be emailed twice.
--
-- The live send in src/lib/partners/outreach.ts was: pre-flight (status = 'planned', approved, no blocker) -> email -> partners_mark_dispatched.
-- Nothing between the pre-flight and the mark was exclusive, and partners_mark_dispatched did not check the status it was moving from. Two
-- concurrent "dispatch" requests (a double click, a retry after a timeout, two admins) therefore both passed the pre-flight and BOTH emailed the
-- partner. The second mark was a silent no-op. A mark could also flip a closed outreach (declined, no_response) back to 'sent'.
--
-- Fix, in the database where the rule belongs:
--   1. partner_outreach_send_claims: at most one row per outreach (primary key). partners_claim_send() re-runs the pre-flight under a row lock and
--      inserts the claim; the loser of a race gets {ok:false, reason:'send_in_flight'} and must not email.
--   2. partners_release_send_claim(): called only when the mailer definitively reports "not accepted", so a later retry is possible. A claim that is
--      never released (the process died between the email and the mark) stays in place: the outcome is unknown, so it is never auto-resent. A person
--      resolves it with "confirm_sent" (mode 'manual') after checking the provider's log.
--   3. partners_mark_dispatched() now refuses to leave anything but 'planned' (bad_transition), requires an unreleased claim for mode 'email', and
--      still runs the blocker checks first so an approved-but-suppressed message reports the blocker.
--
-- Rollback: restore partners_mark_dispatched from 0078; drop function public.partners_claim_send(uuid, text), public.partners_release_send_claim(uuid, text);
--   drop table public.partner_outreach_send_claims.

create table public.partner_outreach_send_claims (
  outreach_id uuid primary key references public.growth_outreach (id) on delete cascade,
  claimed_by text not null check (length(btrim(claimed_by)) > 0),
  claimed_at timestamptz not null default now(),
  released_at timestamptz,
  released_reason text check (released_reason is null or length(released_reason) <= 200)
);
alter table public.partner_outreach_send_claims enable row level security;
revoke all on table public.partner_outreach_send_claims from public, anon, authenticated;

-- Pre-flight plus an exclusive claim. Returns the pre-flight object (ok, to, channel, subject, body, contentHash) for the one caller that wins,
-- {ok:false, reason:<blocker>} when the message may not go, and {ok:false, reason:'send_in_flight'} when someone else already holds the claim.
create or replace function public.partners_claim_send(p_outreach uuid, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.growth_outreach%rowtype; pre jsonb; n int;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into o from public.growth_outreach where id = p_outreach for update; -- serialises concurrent claimers on this outreach
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  pre := public.partners_send_preflight(p_outreach);
  if coalesce((pre->>'ok')::boolean, false) is not true then return pre; end if;
  insert into public.partner_outreach_send_claims (outreach_id, claimed_by) values (p_outreach, p_actor)
  on conflict (outreach_id) do update set claimed_by = excluded.claimed_by, claimed_at = now(), released_at = null, released_reason = null
    where public.partner_outreach_send_claims.released_at is not null;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'reason', 'send_in_flight'); end if;
  return pre;
end $$;
revoke all on function public.partners_claim_send(uuid, text) from public, anon, authenticated;
grant execute on function public.partners_claim_send(uuid, text) to service_role;

create or replace function public.partners_release_send_claim(p_outreach uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  update public.partner_outreach_send_claims set released_at = now(), released_reason = left(coalesce(p_reason, 'released'), 200)
   where outreach_id = p_outreach and released_at is null
     and exists (select 1 from public.growth_outreach o where o.id = p_outreach and o.status = 'planned');
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.partners_release_send_claim(uuid, text) from public, anon, authenticated;
grant execute on function public.partners_release_send_claim(uuid, text) to service_role;

create or replace function public.partners_mark_dispatched(p_outreach uuid, p_mode text, p_message_id text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.growth_outreach%rowtype; v_block text;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  if p_mode not in ('export', 'email', 'manual') then raise exception 'partners:bad_mode' using errcode = 'P0001'; end if;
  select * into o from public.growth_outreach where id = p_outreach for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  -- Only a planned outreach can be exported or sent. Anything else (already sent, declined, closed) is never moved again.
  if o.status <> 'planned' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  if p_mode = 'export' then
    if o.approval_state <> 'approved' then raise exception 'growth:outreach_not_approved' using errcode = 'P0001'; end if;
    update public.growth_outreach set dispatch = 'export', exported_at = now() where id = p_outreach;
    return jsonb_build_object('outreachId', p_outreach, 'status', o.status, 'sent', false);
  end if;
  if o.approval_state <> 'approved' or o.approved_hash is null or o.approved_hash is distinct from o.content_hash then raise exception 'growth:outreach_not_approved' using errcode = 'P0001'; end if;
  v_block := public.partners_outreach_blockers(o.partner_id, o.contact_id, o.channel, o.id);
  if v_block <> 'ok' then raise exception 'growth:%', v_block using errcode = 'P0001'; end if;
  if p_mode = 'email' and not exists (select 1 from public.partner_outreach_send_claims c where c.outreach_id = p_outreach and c.released_at is null) then
    raise exception 'partners:no_send_claim' using errcode = 'P0001';
  end if;
  update public.growth_outreach set status = 'sent', dispatch = p_mode, provider_message_id = left(p_message_id, 200), sent_at = now() where id = p_outreach;
  return jsonb_build_object('outreachId', p_outreach, 'status', 'sent', 'sent', true);
end $$;
revoke all on function public.partners_mark_dispatched(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.partners_mark_dispatched(uuid, text, text, text) to service_role;
