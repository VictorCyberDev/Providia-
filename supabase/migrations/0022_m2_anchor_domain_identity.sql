-- M2 repair/hardening — anchor the first resolved domain identity in the collector record.
--
-- 0021 establishes the shadow graph. This migration makes its trigger an internal
-- SECURITY DEFINER boundary so service-role collector writes do not depend on EXECUTE
-- grants for private helper functions, and writes the resolved IDs back into record.domain.
-- That turns deterministic first-import IDs into stable IDs across later name/title edits.

-- A programme page is not necessarily the provider's website. 0021 used the current
-- official opportunity URL as a provisional provider website during its backfill; clear
-- that unproven inference rather than carrying a false provider fact into M3.
update public.opportunity_providers
set website_url = null
where website_url is not null;

create or replace function private.sync_collected_opportunity_domain()
returns trigger
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v_provider_name text;
  v_provider_slug text;
  v_provider_host_slug text;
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
  v_existing_domain jsonb;
begin
  begin
    v_existing_domain := case
      when jsonb_typeof(new.record->'domain') = 'object' then new.record->'domain'
      else '{}'::jsonb
    end;

    v_title := coalesce(nullif(trim(new.record->>'title'), ''), new.slug);
    v_provider_name := coalesce(nullif(trim(new.record->>'provider'), ''), 'Unknown provider');
    v_provider_host_slug := private.opportunity_slugify(
      substring(coalesce(new.record->>'officialUrl', '') from '^https?://(?:www\.)?([^/]+)')
    );
    v_provider_slug := coalesce(
      nullif(private.opportunity_slugify(v_existing_domain->>'providerSlug'), ''),
      nullif(private.opportunity_slugify(v_provider_name), ''),
      nullif(v_provider_host_slug, ''),
      'unknown-provider'
    );
    v_provider_id := coalesce(nullif(v_existing_domain->>'providerId', ''), 'provider:' || v_provider_slug);
    v_programme_slug := coalesce(
      nullif(private.opportunity_slugify(v_existing_domain->>'programmeSlug'), ''),
      private.opportunity_programme_slug(new.slug)
    );
    v_programme_id := coalesce(
      nullif(v_existing_domain->>'programmeId', ''),
      'programme:' || v_provider_slug || ':' || v_programme_slug
    );
    v_cycle_key := coalesce(
      nullif(v_existing_domain->>'cycleKey', ''),
      private.opportunity_cycle_key(new.slug, v_title)
    );
    v_cycle_id := coalesce(nullif(v_existing_domain->>'cycleId', ''), 'cycle:' || new.slug);
    v_kind := coalesce(
      nullif(v_existing_domain->>'kind', ''),
      private.opportunity_domain_kind(new.record)
    );
    v_programme_name := private.opportunity_programme_name(v_title);
    v_host := upper(coalesce(nullif(new.record->>'hostCountry', ''), 'XX'));

    select coalesce(array_agg(value), '{}') into v_levels
      from jsonb_array_elements_text(coalesce(new.record->'levels', '[]'::jsonb));
    select coalesce(array_agg(value), '{}') into v_fields
      from jsonb_array_elements_text(coalesce(new.record->'fields', '[]'::jsonb));
    select coalesce(array_agg(value), '{}') into v_destinations
      from jsonb_array_elements_text(
        case when jsonb_typeof(new.record->'destinations') = 'array'
          then new.record->'destinations'
          else '[]'::jsonb
        end
      );

    insert into public.opportunity_providers(id, slug, name, website_url)
    values (v_provider_id, v_provider_slug, v_provider_name, null)
    on conflict (id) do update set
      name = excluded.name,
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
      case new.status
        when 'live' then 'live'
        when 'expired' then 'expired'
        when 'rejected' then 'rejected'
        else 'archived'
      end,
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
      case when coalesce(new.record->>'lastVerified', '') <> ''
        then 'source_confirmed'
        else 'unverified'
      end,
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

    -- Persist the resolved identity into the source record. Subsequent collector status/data
    -- updates and build-time projection reuse these exact IDs rather than re-deriving them from
    -- mutable provider/title text.
    new.record := jsonb_set(
      new.record,
      '{domain}',
      v_existing_domain || jsonb_build_object(
        'providerId', v_provider_id,
        'providerSlug', v_provider_slug,
        'programmeId', v_programme_id,
        'programmeSlug', v_programme_slug,
        'cycleId', v_cycle_id,
        'cycleKey', v_cycle_key,
        'kind', v_kind,
        'legacySlug', new.slug
      ),
      true
    );

    new.domain_cycle_id := v_cycle_id;
    new.domain_synced_at := now();
    new.domain_sync_error := null;
  exception when others then
    -- The shadow graph must never block the existing collector/publication path.
    new.domain_cycle_id := null;
    new.domain_synced_at := now();
    new.domain_sync_error := left(sqlstate || ': ' || sqlerrm, 1000);
  end;
  return new;
end;
$$;

revoke all on function private.sync_collected_opportunity_domain() from public, anon, authenticated;

-- Re-run every current collector row through the hardened trigger so IDs are anchored
-- and any transient 0021 sync error is either cleared or remains explicit for review.
update public.collected_opportunities
set record = record;

-- 0021 may have created a provisional identity before 0022's global-safe provider fallback
-- was available. Remove only shadow entities that are no longer referenced by any cycle/programme.
delete from public.opportunity_programmes p
where not exists (
  select 1 from public.opportunity_cycles c where c.programme_id = p.id
);

delete from public.opportunity_providers p
where not exists (
  select 1 from public.opportunity_programmes g where g.provider_id = p.id
);
