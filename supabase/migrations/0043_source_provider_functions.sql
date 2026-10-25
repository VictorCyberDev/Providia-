-- 0043_source_provider_functions (M12): service-role-only wrappers for the provider network and correction workflow.
-- Additive. Every function is security definer with a pinned search_path, validates its input, records the actor in
-- public.source_audit_log, and is revoked from public/anon/authenticated.
--
-- None of them verifies anything about an opportunity. Domain "verified" and ownership "owner" are editorial claims about a
-- PROVIDER's web presence; M3 fact verification remains private.m3_verify_cycle and its strict gate.
--
-- Rollback: drop the functions below (signatures in the revoke list at the end of this file).

create or replace function private.source_audit(p_type text, p_id text, p_action text, p_actor text, p_detail jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = pg_catalog, public
as $$
  insert into public.source_audit_log (subject_type, subject_id, action, actor_ref, detail) values (p_type, p_id, p_action, p_actor, coalesce(p_detail, '{}'::jsonb));
$$;
revoke all on function private.source_audit(text,text,text,text,jsonb) from public, anon, authenticated;

create or replace function public.source_register_provider_domain(p_provider_id text, p_domain text, p_kind text, p_actor_ref text)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_id bigint; v_domain text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_domain, '')));
begin
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null then raise exception 'an actor reference is required'; end if;
  perform 1 from public.opportunity_providers where id = p_provider_id;
  if not found then raise exception 'Unknown provider %', p_provider_id; end if;
  v_domain := pg_catalog.regexp_replace(v_domain, '^www\.', '');
  insert into public.provider_domains (provider_id, domain, kind) values (p_provider_id, v_domain, coalesce(p_kind, 'primary'))
  on conflict (provider_id, domain) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.provider_domains where provider_id = p_provider_id and domain = v_domain;
  else
    perform private.source_audit('provider_domain', v_id::text, 'registered', p_actor_ref, pg_catalog.jsonb_build_object('provider_id', p_provider_id, 'domain', v_domain));
  end if;
  return v_id;
end;
$$;

-- Verification is an editorial decision with a stated basis. It is the only way a domain becomes 'verified'.
create or replace function public.source_set_domain_verification(p_domain_id bigint, p_state text, p_actor_ref text, p_basis text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_state not in ('verified','rejected','unverified') then raise exception 'unsupported verification state %', p_state; end if;
  if p_state <> 'unverified' and (nullif(pg_catalog.btrim(p_actor_ref), '') is null or nullif(pg_catalog.btrim(p_basis), '') is null) then
    raise exception 'verification needs an editorial actor and a stated basis';
  end if;
  update public.provider_domains
     set verification_state = p_state,
         verified_by = case when p_state = 'unverified' then null else p_actor_ref end,
         verification_basis = case when p_state = 'unverified' then null else p_basis end,
         verified_at = case when p_state = 'unverified' then null else pg_catalog.now() end
   where id = p_domain_id;
  if not found then raise exception 'Unknown provider domain %', p_domain_id; end if;
  perform private.source_audit('provider_domain', p_domain_id::text, 'verification:' || p_state, coalesce(nullif(pg_catalog.btrim(p_actor_ref), ''), 'system'), pg_catalog.jsonb_build_object('basis', p_basis));
end;
$$;

create or replace function public.source_add_provider_contact(p_provider_id text, p_purpose text, p_kind text, p_value text, p_obtained_via text, p_source_url text, p_actor_ref text)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_id bigint;
begin
  perform 1 from public.opportunity_providers where id = p_provider_id;
  if not found then raise exception 'Unknown provider %', p_provider_id; end if;
  insert into public.provider_contacts (provider_id, purpose, kind, value, obtained_via, source_url, obtained_by)
  values (p_provider_id, p_purpose, p_kind, pg_catalog.btrim(p_value), p_obtained_via, p_source_url, p_actor_ref)
  returning id into v_id;
  perform private.source_audit('provider_contact', v_id::text, 'added', p_actor_ref, pg_catalog.jsonb_build_object('provider_id', p_provider_id, 'obtained_via', p_obtained_via));
  return v_id;
end;
$$;

-- Ownership. 'owner' requires that the source's host is (under) a VERIFIED domain of that provider.
create or replace function public.source_set_ownership(p_source_id bigint, p_provider_id text, p_relation text, p_actor_ref text, p_basis text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_url text; v_host text; v_domain_id bigint;
begin
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null or nullif(pg_catalog.btrim(p_basis), '') is null then raise exception 'an actor and a basis are required'; end if;
  select url into v_url from public.opportunity_sources where id = p_source_id;
  if v_url is null then raise exception 'Unknown source %', p_source_id; end if;
  perform 1 from public.opportunity_providers where id = p_provider_id;
  if not found then raise exception 'Unknown provider %', p_provider_id; end if;
  v_host := pg_catalog.lower(pg_catalog.regexp_replace((pg_catalog.regexp_match(v_url, '^https?://([^/:?#]+)'))[1], '^www\.', ''));
  select d.id into v_domain_id from public.provider_domains d
   where d.provider_id = p_provider_id and d.verification_state = 'verified' and (v_host = d.domain or v_host like '%.' || d.domain)
   order by length(d.domain) desc limit 1;
  if p_relation = 'owner' and v_domain_id is null then
    raise exception 'owner requires the source host to be under a verified domain of the provider';
  end if;
  insert into public.source_ownership (source_id, provider_id, relation, domain_id, basis, set_by)
  values (p_source_id, p_provider_id, p_relation, case when p_relation = 'owner' then v_domain_id end, p_basis, p_actor_ref)
  on conflict (source_id) do update set provider_id = excluded.provider_id, relation = excluded.relation, domain_id = excluded.domain_id, basis = excluded.basis, set_by = excluded.set_by;
  perform private.source_audit('source_ownership', p_source_id::text, 'set:' || p_relation, p_actor_ref, pg_catalog.jsonb_build_object('provider_id', p_provider_id));
end;
$$;

create or replace function public.source_set_programme_role(p_provider_id text, p_programme_id text, p_role text, p_source_id bigint, p_actor_ref text, p_basis text)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_id bigint;
begin
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null or nullif(pg_catalog.btrim(p_basis), '') is null then raise exception 'an actor and a basis are required'; end if;
  insert into public.source_programme_roles (provider_id, programme_id, role, source_id, basis, set_by)
  values (p_provider_id, p_programme_id, p_role, p_source_id, p_basis, p_actor_ref)
  on conflict (provider_id, programme_id, role) do update set source_id = excluded.source_id, basis = excluded.basis, set_by = excluded.set_by
  returning id into v_id;
  perform private.source_audit('programme_role', v_id::text, 'set:' || p_role, p_actor_ref, pg_catalog.jsonb_build_object('provider_id', p_provider_id, 'programme_id', p_programme_id));
  return v_id;
end;
$$;

-- Corrections: a claim, never a fact. Submitting changes nothing about the opportunity.
create or replace function public.source_submit_correction(p_provider_id text, p_cycle_id text, p_fact_key text, p_claimed_value jsonb, p_evidence_url text, p_contact_id bigint, p_note text)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_id bigint;
begin
  perform 1 from public.opportunity_providers where id = p_provider_id;
  if not found then raise exception 'Unknown provider %', p_provider_id; end if;
  if p_cycle_id is not null then
    perform 1 from public.opportunity_cycles c join public.opportunity_programmes p on p.id = c.programme_id where c.id = p_cycle_id and p.provider_id = p_provider_id;
    if not found then raise exception 'cycle % does not belong to provider %', p_cycle_id, p_provider_id; end if;
  end if;
  if p_contact_id is not null then
    perform 1 from public.provider_contacts where id = p_contact_id and provider_id = p_provider_id;
    if not found then raise exception 'contact does not belong to the provider'; end if;
  end if;
  if p_claimed_value is null then raise exception 'a claimed value is required'; end if;
  insert into public.source_corrections (provider_id, cycle_id, fact_key, claimed_value, evidence_url, contact_id, note)
  values (p_provider_id, p_cycle_id, p_fact_key, p_claimed_value, p_evidence_url, p_contact_id, left(p_note, 2000))
  returning id into v_id;
  perform private.source_audit('correction', v_id::text, 'submitted', coalesce(p_contact_id::text, 'provider:' || p_provider_id), pg_catalog.jsonb_build_object('fact_key', p_fact_key, 'cycle_id', p_cycle_id));
  return v_id;
end;
$$;

-- Review. Accepting a correction does NOT edit the fact: it opens a fact-level review flag so an editor records evidence
-- through the M3 gate. Rejecting or withdrawing leaves everything as it was.
create or replace function public.source_review_correction(p_correction_id bigint, p_to_state text, p_actor_ref text, p_note text)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare r public.source_corrections%rowtype; v_flag bigint;
begin
  if p_to_state not in ('under_review','accepted','rejected','withdrawn') then raise exception 'unsupported correction state %', p_to_state; end if;
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null then raise exception 'an editorial actor is required'; end if;
  if p_to_state in ('accepted','rejected') and nullif(pg_catalog.btrim(p_note), '') is null then raise exception 'a decision needs a note'; end if;
  select * into r from public.source_corrections where id = p_correction_id for update;
  if not found then raise exception 'Unknown correction %', p_correction_id; end if;
  update public.source_corrections
     set state = p_to_state,
         decided_by = case when p_to_state in ('accepted','rejected') then p_actor_ref else decided_by end,
         decided_at = case when p_to_state in ('accepted','rejected') then pg_catalog.now() else decided_at end,
         decision_note = case when p_to_state in ('accepted','rejected') then p_note else decision_note end
   where id = p_correction_id;
  if p_to_state = 'accepted' and r.cycle_id is not null then
    insert into public.source_fact_flags (cycle_id, fact_key, reason)
    values (r.cycle_id, r.fact_key, 'accepted provider correction #' || r.id::text || ' awaits evidence review')
    returning id into v_flag;
  end if;
  perform private.source_audit('correction', p_correction_id::text, 'state:' || p_to_state, p_actor_ref, pg_catalog.jsonb_build_object('flag_id', v_flag));
  return v_flag;
end;
$$;

-- Clearing a flag is an accountable editorial act. It states that the fact was reviewed; it changes no fact and no verification.
create or replace function public.source_clear_fact_flag(p_flag_id bigint, p_actor_ref text, p_note text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null or nullif(pg_catalog.btrim(p_note), '') is null then raise exception 'clearing a flag needs an actor and a note'; end if;
  update public.source_fact_flags set flag_state = 'cleared', cleared_at = pg_catalog.now(), cleared_by = p_actor_ref, clear_note = p_note where id = p_flag_id;
  if not found then raise exception 'Unknown fact flag %', p_flag_id; end if;
  perform private.source_audit('fact_flag', p_flag_id::text, 'cleared', p_actor_ref, pg_catalog.jsonb_build_object('note', p_note));
end;
$$;

revoke all on function public.source_register_provider_domain(text,text,text,text) from public, anon, authenticated;
revoke all on function public.source_set_domain_verification(bigint,text,text,text) from public, anon, authenticated;
revoke all on function public.source_add_provider_contact(text,text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.source_set_ownership(bigint,text,text,text,text) from public, anon, authenticated;
revoke all on function public.source_set_programme_role(text,text,text,bigint,text,text) from public, anon, authenticated;
revoke all on function public.source_submit_correction(text,text,text,jsonb,text,bigint,text) from public, anon, authenticated;
revoke all on function public.source_review_correction(bigint,text,text,text) from public, anon, authenticated;
revoke all on function public.source_clear_fact_flag(bigint,text,text) from public, anon, authenticated;
grant execute on function public.source_register_provider_domain(text,text,text,text) to service_role;
grant execute on function public.source_set_domain_verification(bigint,text,text,text) to service_role;
grant execute on function public.source_add_provider_contact(text,text,text,text,text,text,text) to service_role;
grant execute on function public.source_set_ownership(bigint,text,text,text,text) to service_role;
grant execute on function public.source_set_programme_role(text,text,text,bigint,text,text) to service_role;
grant execute on function public.source_submit_correction(text,text,text,jsonb,text,bigint,text) to service_role;
grant execute on function public.source_review_correction(bigint,text,text,text) to service_role;
grant execute on function public.source_clear_fact_flag(bigint,text,text) to service_role;
