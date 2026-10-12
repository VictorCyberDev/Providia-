-- M2 — Opportunity Domain Core
--
-- Establish permanent Provider -> Programme -> Cycle identity beneath the current public listing slug.
-- This is intentionally shadow-first: collected_opportunities remains the production publishing source.
-- Domain sync failures are recorded on the legacy row and MUST NOT block collector publication.

create extension if not exists unaccent with schema extensions;

create table if not exists public.opportunity_providers (
  id text primary key,
  slug text not null unique,
  name text not null,
  website_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunity_providers_id_shape check (id like 'provider:%'),
  constraint opportunity_providers_slug_shape check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

create table if not exists public.opportunity_programmes (
  id text primary key,
  provider_id text not null references public.opportunity_providers(id) on update cascade on delete restrict,
  slug text not null,
  name text not null,
  kind text not null default 'other',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunity_programmes_id_shape check (id like 'programme:%'),
  constraint opportunity_programmes_slug_shape check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint opportunity_programmes_kind check (kind = any (array[
    'scholarship','bursary','fellowship','grant','award','competition','internship',
    'graduate_programme','traineeship','accelerator','research_opportunity','exchange',
    'training','conference','other'
  ])),
  constraint opportunity_programmes_status check (status = any (array['active','inactive','archived'])),
  unique (provider_id, slug)
);

create table if not exists public.opportunity_cycles (
  id text primary key,
  programme_id text not null references public.opportunity_programmes(id) on update cascade on delete restrict,
  cycle_key text not null,
  legacy_slug text not null unique,
  title text not null,
  status text not null default 'live',
  opens_on date,
  deadline date,
  host_country text,
  levels text[] not null default '{}',
  fields text[] not null default '{}',
  destinations text[] not null default '{}',
  funding jsonb not null default '{}'::jsonb,
  eligibility jsonb not null default '{}'::jsonb,
  requirements jsonb not null default '[]'::jsonb,
  official_url text,
  application_url text,
  source_url text,
  verification_state text not null default 'unverified',
  change_state text not null default 'unknown',
  source_origin text not null default 'collector',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunity_cycles_id_shape check (id like 'cycle:%'),
  constraint opportunity_cycles_status check (status = any (array['live','closed','expired','rejected','archived','withdrawn'])),
  constraint opportunity_cycles_verification_state check (verification_state = any (array[
    'unverified','source_confirmed','verified','needs_review','source_unavailable','invalid','scam'
  ])),
  constraint opportunity_cycles_change_state check (change_state = any (array['unknown','unchanged','changed','review_required'])),
  constraint opportunity_cycles_origin check (source_origin = any (array['collector','editorial','migration'])),
  unique (programme_id, cycle_key)
);

create index if not exists opportunity_programmes_provider_idx on public.opportunity_programmes(provider_id);
create index if not exists opportunity_cycles_programme_idx on public.opportunity_cycles(programme_id);
create index if not exists opportunity_cycles_deadline_idx on public.opportunity_cycles(deadline) where deadline is not null;
create index if not exists opportunity_cycles_status_deadline_idx on public.opportunity_cycles(status, deadline);

alter table public.opportunity_providers enable row level security;
alter table public.opportunity_programmes enable row level security;
alter table public.opportunity_cycles enable row level security;

-- M2 graph is server-only until public graph/query contracts are explicitly authorized.
revoke all on public.opportunity_providers from public, anon, authenticated;
revoke all on public.opportunity_programmes from public, anon, authenticated;
revoke all on public.opportunity_cycles from public, anon, authenticated;
grant select, insert, update, delete on public.opportunity_providers to service_role;
grant select, insert, update, delete on public.opportunity_programmes to service_role;
grant select, insert, update, delete on public.opportunity_cycles to service_role;

alter table public.collected_opportunities
  add column if not exists domain_cycle_id text references public.opportunity_cycles(id) on update cascade on delete set null,
  add column if not exists domain_synced_at timestamptz,
  add column if not exists domain_sync_error text;

create index if not exists collected_opportunities_domain_cycle_idx
  on public.collected_opportunities(domain_cycle_id)
  where domain_cycle_id is not null;

create or replace function private.opportunity_slugify(p_value text)
returns text
language sql
stable
set search_path = public, extensions
as $$
  select trim(both '-' from regexp_replace(
    regexp_replace(lower(extensions.unaccent(coalesce(p_value, ''))), '[^a-z0-9]+', '-', 'g'),
    '-+', '-', 'g'
  ));
$$;

create or replace function private.opportunity_programme_slug(p_legacy_slug text)
returns text
language sql
immutable
as $$
  select coalesce(nullif(trim(both '-' from regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(coalesce(p_legacy_slug, '')), '-(?:class|cohort|intake)-of-20[0-9]{2}$', '', 'i'),
        '-(?:class|cohort|intake)-20[0-9]{2}$', '', 'i'
      ),
      '-20[0-9]{2}-(?:20)?[0-9]{2}$', '', 'i'
    ),
    '-20[0-9]{2}$', '', 'i'
  )), ''), lower(coalesce(p_legacy_slug, 'opportunity')));
$$;

create or replace function private.opportunity_cycle_key(p_legacy_slug text, p_title text)
returns text
language plpgsql
immutable
as $$
declare
  v text := replace(replace(replace(lower(coalesce(p_legacy_slug, '') || ' ' || coalesce(p_title, '')), '–', '-'), '—', '-'), '/', '-');
  m text[];
begin
  select regexp_match(v, '(20[0-9]{2})-(20[0-9]{2}|[0-9]{2})(?:[^0-9]|$)') into m;
  if m is not null then
    return m[1] || '-' || case when length(m[2]) = 2 then left(m[1], 2) || m[2] else m[2] end;
  end if;
  select regexp_match(v, '(20[0-9]{2})(?:[^0-9]|$)') into m;
  if m is not null then return m[1]; end if;
  return 'one-off:' || coalesce(nullif(p_legacy_slug, ''), 'opportunity');
end;
$$;

create or replace function private.opportunity_programme_name(p_title text)
returns text
language sql
immutable
as $$
  select coalesce(nullif(trim(regexp_replace(
    regexp_replace(
      coalesce(p_title, ''),
      '[[:space:]]+(?:class|cohort|intake)(?:[[:space:]]+of)?[[:space:]]+20[0-9]{2}[[:space:]]*$',
      '',
      'i'
    ),
    '[[:space:]]+20[0-9]{2}(?:[[:space:]]*[-/–—][[:space:]]*(?:20)?[0-9]{2})?[[:space:]]*$',
    '',
    'i'
  )), ''), coalesce(p_title, 'Opportunity'));
$$;

create or replace function private.opportunity_domain_kind(p_record jsonb)
returns text
language plpgsql
immutable
as $$
declare
  explicit text := lower(coalesce(p_record->'domain'->>'kind', ''));
  source_type text := lower(coalesce(p_record->>'type', ''));
  t text := lower(coalesce(p_record->>'title', '') || ' ' || coalesce(p_record->>'shortTitle', ''));
begin
  if explicit = any (array['scholarship','bursary','fellowship','grant','award','competition','internship','graduate_programme','traineeship','accelerator','research_opportunity','exchange','training','conference','other']) then
    return explicit;
  end if;
  if source_type = 'graduate_program' or source_type = 'graduate-programme' then return 'graduate_programme'; end if;
  if source_type = 'research' then return 'research_opportunity'; end if;
  if source_type = any (array['scholarship','bursary','fellowship','grant','award','competition','internship','graduate_programme','traineeship','accelerator','research_opportunity','exchange','training','conference','other']) then return source_type; end if;
  if t ~ '(^|[^a-z0-9])bursar(y|ies)([^a-z0-9]|$)' then return 'bursary'; end if;
  if t ~ '(^|[^a-z0-9])fellow(ship)?s?([^a-z0-9]|$)' then return 'fellowship'; end if;
  if t ~ '(^|[^a-z0-9])intern(ship)?s?([^a-z0-9]|$)' then return 'internship'; end if;
  if t ~ '(^|[^a-z0-9])trainee(ship)?s?([^a-z0-9]|$)' then return 'traineeship'; end if;
  if t ~ '(^|[^a-z0-9])accelerator([^a-z0-9]|$)' then return 'accelerator'; end if;
  if t ~ '(^|[^a-z0-9])(exchange|mobility)([^a-z0-9]|$)' then return 'exchange'; end if;
  if t ~ '(^|[^a-z0-9])conference([^a-z0-9]|$)' then return 'conference'; end if;
  if t ~ '(^|[^a-z0-9])(training|bootcamp|academy)([^a-z0-9]|$)' then return 'training'; end if;
  if t ~ '(^|[^a-z0-9])(prize|competition|challenge|contest|hackathon|olympiad)([^a-z0-9]|$)' then return 'competition'; end if;
  if t ~ '(^|[^a-z0-9])grants?([^a-z0-9]|$)' then return 'grant'; end if;
  if t ~ '(^|[^a-z0-9])awards?([^a-z0-9]|$)' and t !~ 'scholar' then return 'award'; end if;
  if t ~ '(^|[^a-z0-9])(scholarships?|studentships?)([^a-z0-9]|$)' or t ~ 'tuition waiver|financial aid' then return 'scholarship'; end if;
  if t ~ 'graduate (programme|program)' then return 'graduate_programme'; end if;
  if t ~ '(^|[^a-z0-9])research([^a-z0-9]|$)' then return 'research_opportunity'; end if;
  return 'other';
end;
$$;

create or replace function private.sync_collected_opportunity_domain()
returns trigger
language plpgsql
set search_path = public, private, extensions
as $$
declare
  v_provider_name text;
  v_provider_slug text;
  v_provider_id text;
  v_programme_slug text;
  v_programme_id text;
  v_cycle_key text;
  v_cycle_id text;
  v_kind text;
  v_title text;
  v_programme_name text;
  v_host text;
  v_levels text[];
  v_fields text[];
  v_destinations text[];
begin
  begin
    v_title := coalesce(nullif(trim(new.record->>'title'), ''), new.slug);
    v_provider_name := coalesce(nullif(trim(new.record->>'provider'), ''), 'Unknown provider');
    v_provider_slug := coalesce(nullif(private.opportunity_slugify(coalesce(new.record->'domain'->>'providerSlug', v_provider_name)), ''), 'unknown-provider');
    v_provider_id := coalesce(nullif(new.record->'domain'->>'providerId', ''), 'provider:' || v_provider_slug);
    v_programme_slug := coalesce(nullif(private.opportunity_slugify(new.record->'domain'->>'programmeSlug'), ''), private.opportunity_programme_slug(new.slug));
    v_programme_id := coalesce(nullif(new.record->'domain'->>'programmeId', ''), 'programme:' || v_provider_slug || ':' || v_programme_slug);
    v_cycle_key := coalesce(nullif(new.record->'domain'->>'cycleKey', ''), private.opportunity_cycle_key(new.slug, v_title));
    v_cycle_id := coalesce(nullif(new.record->'domain'->>'cycleId', ''), 'cycle:' || new.slug);
    v_kind := private.opportunity_domain_kind(new.record);
    v_programme_name := private.opportunity_programme_name(v_title);
    v_host := upper(coalesce(nullif(new.record->>'hostCountry', ''), 'XX'));

    select coalesce(array_agg(value), '{}') into v_levels
      from jsonb_array_elements_text(coalesce(new.record->'levels', '[]'::jsonb));
    select coalesce(array_agg(value), '{}') into v_fields
      from jsonb_array_elements_text(coalesce(new.record->'fields', '[]'::jsonb));
    select coalesce(array_agg(value), '{}') into v_destinations
      from jsonb_array_elements_text(case when jsonb_typeof(new.record->'destinations') = 'array' then new.record->'destinations' else '[]'::jsonb end);

    insert into public.opportunity_providers(id, slug, name, website_url)
    values (v_provider_id, v_provider_slug, v_provider_name, new.record->>'officialUrl')
    on conflict (id) do update set
      name = excluded.name,
      website_url = coalesce(public.opportunity_providers.website_url, excluded.website_url),
      updated_at = now();

    insert into public.opportunity_programmes(id, provider_id, slug, name, kind, status)
    values (v_programme_id, v_provider_id, v_programme_slug, v_programme_name, v_kind, 'active')
    on conflict (id) do update set
      name = excluded.name,
      kind = excluded.kind,
      status = 'active',
      updated_at = now();

    insert into public.opportunity_cycles(
      id, programme_id, cycle_key, legacy_slug, title, status, opens_on, deadline, host_country,
      levels, fields, destinations, funding, eligibility, requirements, official_url, application_url,
      source_url, verification_state, change_state, source_origin
    ) values (
      v_cycle_id,
      v_programme_id,
      v_cycle_key,
      new.slug,
      v_title,
      case new.status when 'live' then 'live' when 'expired' then 'expired' when 'rejected' then 'rejected' else 'archived' end,
      nullif(new.record->>'opens', '')::date,
      new.deadline,
      v_host,
      v_levels,
      v_fields,
      v_destinations,
      jsonb_build_object('type', new.record->'funding', 'amountText', new.record->'amountText'),
      jsonb_build_object(
        'countries', coalesce(new.record->'eligibleCountries', 'null'::jsonb),
        'note', new.record->'eligibilityNote',
        'minCgpa', coalesce(new.record->'minCgpa', 'null'::jsonb)
      ),
      coalesce(new.record->'requirements', '[]'::jsonb),
      new.record->>'officialUrl',
      new.record->>'applicationUrl',
      new.record->>'officialUrl',
      case when coalesce(new.record->>'lastVerified', '') <> '' then 'source_confirmed' else 'unverified' end,
      'unknown',
      'collector'
    )
    on conflict (id) do update set
      programme_id = excluded.programme_id,
      cycle_key = excluded.cycle_key,
      legacy_slug = excluded.legacy_slug,
      title = excluded.title,
      status = excluded.status,
      opens_on = excluded.opens_on,
      deadline = excluded.deadline,
      host_country = excluded.host_country,
      levels = excluded.levels,
      fields = excluded.fields,
      destinations = excluded.destinations,
      funding = excluded.funding,
      eligibility = excluded.eligibility,
      requirements = excluded.requirements,
      official_url = excluded.official_url,
      application_url = excluded.application_url,
      source_url = excluded.source_url,
      verification_state = excluded.verification_state,
      updated_at = now();

    new.domain_cycle_id := v_cycle_id;
    new.domain_synced_at := now();
    new.domain_sync_error := null;
  exception when others then
    -- M2 shadow graph must never break the existing collector/publication path.
    new.domain_cycle_id := null;
    new.domain_synced_at := now();
    new.domain_sync_error := left(sqlstate || ': ' || sqlerrm, 1000);
  end;
  return new;
end;
$$;

revoke all on function private.opportunity_slugify(text) from public, anon, authenticated;
revoke all on function private.opportunity_programme_slug(text) from public, anon, authenticated;
revoke all on function private.opportunity_cycle_key(text, text) from public, anon, authenticated;
revoke all on function private.opportunity_programme_name(text) from public, anon, authenticated;
revoke all on function private.opportunity_domain_kind(jsonb) from public, anon, authenticated;
revoke all on function private.sync_collected_opportunity_domain() from public, anon, authenticated;

drop trigger if exists collected_opportunities_domain_sync on public.collected_opportunities;
create trigger collected_opportunities_domain_sync
before insert or update of slug, status, record, deadline
on public.collected_opportunities
for each row execute function private.sync_collected_opportunity_domain();

-- Backfill all existing collector rows through the same shadow-sync contract used by future writes.
update public.collected_opportunities
set record = record;
