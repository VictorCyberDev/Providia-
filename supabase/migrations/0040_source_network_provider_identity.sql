-- 0040_source_network_provider_identity (M12): provider identity for the source network.
-- Additive. New tables only; no existing table, grant or function is altered.
--
-- What this adds
--   provider_domains            domains a provider is known to publish on, with an editorial verification state
--   provider_contacts           contacts, only where legitimately obtained, always with the place they were obtained
--   source_ownership            which provider a source belongs to and how (owner needs a verified provider domain)
--   source_programme_roles      provider <-> programme relationships (administrator, funder, host, partner)
--   source_corrections          correction workflow for provider/third-party claims about a fact
--   source_audit_log            append-only record of every editorial action in this module
--
-- Rules
--   * Row-level security is on and no client role has any privilege. service_role may SELECT; every write goes
--     through the security-definer functions in 0043 (inputs validated, actor recorded).
--   * "verified" for a domain/ownership is an EDITORIAL decision. Nothing in this module sets it automatically, and
--     none of it changes opportunity truth or M3 verification.
--
-- Rollback (this migration only): drop table public.source_audit_log, public.source_corrections,
--   public.source_programme_roles, public.source_ownership, public.provider_contacts, public.provider_domains;

create table if not exists public.provider_domains (
  id bigint generated always as identity primary key,
  provider_id text not null references public.opportunity_providers(id) on update cascade on delete restrict,
  domain text not null,
  kind text not null default 'primary',
  verification_state text not null default 'unverified',
  verification_basis text,
  verified_by text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint provider_domains_domain_shape check (
    domain = lower(domain) and domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' and domain !~ '^www\.'
  ),
  constraint provider_domains_kind check (kind = any (array['primary','application','announcement','alias'])),
  constraint provider_domains_state check (verification_state = any (array['unverified','verified','rejected'])),
  constraint provider_domains_verified_audit check (
    verification_state = 'unverified' or (nullif(btrim(verified_by), '') is not null and nullif(btrim(verification_basis), '') is not null and verified_at is not null)
  ),
  unique (provider_id, domain)
);
-- A domain can be verified for at most one provider: two providers cannot both own the same site.
create unique index if not exists provider_domains_one_verified_owner_uq on public.provider_domains(domain) where verification_state = 'verified';
create index if not exists provider_domains_provider_idx on public.provider_domains(provider_id);

create table if not exists public.provider_contacts (
  id bigint generated always as identity primary key,
  provider_id text not null references public.opportunity_providers(id) on update cascade on delete restrict,
  purpose text not null,
  kind text not null,
  value text not null,
  obtained_via text not null,
  source_url text,
  obtained_by text not null,
  obtained_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint provider_contacts_purpose check (purpose = any (array['corrections','verification','partnership'])),
  constraint provider_contacts_kind check (kind = any (array['email','form_url','phone'])),
  constraint provider_contacts_via check (obtained_via = any (array['provider_website','provider_submission','editorial_outreach'])),
  -- A contact scraped from somewhere must say where. Never a bought list, never an inferred address.
  constraint provider_contacts_source_required check (obtained_via = 'provider_submission' or coalesce(source_url ~* '^https://', false)),
  constraint provider_contacts_value_shape check (
    (kind = 'email' and value ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') or (kind = 'form_url' and value ~* '^https://') or (kind = 'phone' and value ~ '^\+?[0-9 ()-]{6,24}$')
  ),
  constraint provider_contacts_actor check (nullif(btrim(obtained_by), '') is not null)
);
create index if not exists provider_contacts_provider_idx on public.provider_contacts(provider_id);

create table if not exists public.source_ownership (
  source_id bigint primary key references public.opportunity_sources(id) on update cascade on delete restrict,
  provider_id text not null references public.opportunity_providers(id) on update cascade on delete restrict,
  relation text not null,
  domain_id bigint references public.provider_domains(id) on update cascade on delete restrict,
  basis text not null,
  set_by text not null,
  created_at timestamptz not null default now(),
  constraint source_ownership_relation check (relation = any (array['owner','delegated','aggregator','third_party'])),
  constraint source_ownership_owner_needs_domain check (relation <> 'owner' or domain_id is not null),
  constraint source_ownership_audit check (nullif(btrim(basis), '') is not null and nullif(btrim(set_by), '') is not null)
);
create index if not exists source_ownership_provider_idx on public.source_ownership(provider_id);
create index if not exists source_ownership_domain_idx on public.source_ownership(domain_id) where domain_id is not null;

create table if not exists public.source_programme_roles (
  id bigint generated always as identity primary key,
  provider_id text not null references public.opportunity_providers(id) on update cascade on delete restrict,
  programme_id text not null references public.opportunity_programmes(id) on update cascade on delete restrict,
  role text not null,
  source_id bigint references public.opportunity_sources(id) on update cascade on delete restrict,
  basis text not null,
  set_by text not null,
  created_at timestamptz not null default now(),
  constraint source_programme_roles_role check (role = any (array['administrator','funder','host','partner'])),
  constraint source_programme_roles_audit check (nullif(btrim(basis), '') is not null and nullif(btrim(set_by), '') is not null),
  unique (provider_id, programme_id, role)
);
create index if not exists source_programme_roles_programme_idx on public.source_programme_roles(programme_id);
create index if not exists source_programme_roles_source_idx on public.source_programme_roles(source_id) where source_id is not null;

create table if not exists public.source_corrections (
  id bigint generated always as identity primary key,
  provider_id text not null references public.opportunity_providers(id) on update cascade on delete restrict,
  cycle_id text references public.opportunity_cycles(id) on update cascade on delete restrict,
  fact_key text not null,
  claimed_value jsonb not null,
  evidence_url text,
  contact_id bigint references public.provider_contacts(id) on update cascade on delete restrict,
  note text,
  state text not null default 'submitted',
  decided_by text,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  constraint source_corrections_fact check (fact_key = any (array[
    'status','opens_on','deadline','funding','eligibility','requirements','language_requirements','application_url','official_url',
    'provider','programme_kind','host_country','levels','fields','destinations'
  ])),
  constraint source_corrections_state check (state = any (array['submitted','under_review','accepted','rejected','withdrawn'])),
  constraint source_corrections_evidence_url check (evidence_url is null or evidence_url ~* '^https://'),
  constraint source_corrections_decision_audit check (
    state in ('submitted','under_review','withdrawn') or (nullif(btrim(decided_by), '') is not null and decided_at is not null)
  )
);
create index if not exists source_corrections_provider_idx on public.source_corrections(provider_id);
create index if not exists source_corrections_cycle_idx on public.source_corrections(cycle_id) where cycle_id is not null;
create index if not exists source_corrections_contact_idx on public.source_corrections(contact_id) where contact_id is not null;
create index if not exists source_corrections_open_idx on public.source_corrections(created_at) where state in ('submitted','under_review');

create table if not exists public.source_audit_log (
  id bigint generated always as identity primary key,
  subject_type text not null,
  subject_id text not null,
  action text not null,
  actor_ref text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint source_audit_log_actor check (nullif(btrim(actor_ref), '') is not null)
);
create index if not exists source_audit_log_subject_idx on public.source_audit_log(subject_type, subject_id, created_at desc);

create or replace function private.source_reject_history_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'source network history is append-only';
end;
$$;
revoke all on function private.source_reject_history_mutation() from public, anon, authenticated;

create trigger source_audit_log_append_only
before update or delete on public.source_audit_log
for each row execute function private.source_reject_history_mutation();

-- Identity of a correction claim is immutable; only its workflow columns may move, and only forward.
create or replace function private.source_validate_correction_update()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.provider_id is distinct from old.provider_id or new.cycle_id is distinct from old.cycle_id or new.fact_key is distinct from old.fact_key
     or new.claimed_value is distinct from old.claimed_value or new.evidence_url is distinct from old.evidence_url
     or new.contact_id is distinct from old.contact_id or new.note is distinct from old.note or new.created_at is distinct from old.created_at then
    raise exception 'a correction claim is immutable; submit a new one';
  end if;
  if new.state is distinct from old.state and not (
       (old.state = 'submitted' and new.state in ('under_review','rejected','withdrawn'))
    or (old.state = 'under_review' and new.state in ('accepted','rejected','withdrawn'))
  ) then
    raise exception 'invalid correction transition % -> %', old.state, new.state;
  end if;
  if old.state in ('accepted','rejected','withdrawn') then
    raise exception 'a decided correction cannot change';
  end if;
  return new;
end;
$$;
revoke all on function private.source_validate_correction_update() from public, anon, authenticated;
create trigger source_corrections_validate_update
before update on public.source_corrections
for each row execute function private.source_validate_correction_update();

-- Domain rows: the domain and provider never change; verification moves only through the 0043 function.
create or replace function private.source_validate_domain_update()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.provider_id is distinct from old.provider_id or new.domain is distinct from old.domain then
    raise exception 'provider domain identity is immutable';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke all on function private.source_validate_domain_update() from public, anon, authenticated;
create trigger provider_domains_validate_update
before update on public.provider_domains
for each row execute function private.source_validate_domain_update();

alter table public.provider_domains enable row level security;
alter table public.provider_contacts enable row level security;
alter table public.source_ownership enable row level security;
alter table public.source_programme_roles enable row level security;
alter table public.source_corrections enable row level security;
alter table public.source_audit_log enable row level security;

revoke all on public.provider_domains, public.provider_contacts, public.source_ownership, public.source_programme_roles, public.source_corrections, public.source_audit_log from public, anon, authenticated;
grant select on public.provider_domains, public.provider_contacts, public.source_ownership, public.source_programme_roles, public.source_corrections, public.source_audit_log to service_role;
