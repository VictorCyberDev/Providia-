-- Normalize applicant eligibility, academic level, subject and funding components without
-- discarding the source evidence already stored in eligibility/funding JSONB.
begin;

alter table public.opportunity_cycles
  add column if not exists academic_levels text[] not null default '{}',
  add column if not exists subject_tags text[] not null default '{}',
  add column if not exists eligible_nationalities text[] not null default '{}',
  add column if not exists eligible_residencies text[] not null default '{}',
  add column if not exists eligibility_regions text[] not null default '{}',
  add column if not exists eligibility_scope text not null default 'unknown',
  add column if not exists funding_components jsonb not null default '[]'::jsonb;

alter table public.opportunity_cycles
  drop constraint if exists opportunity_cycles_eligibility_scope_check;
alter table public.opportunity_cycles
  add constraint opportunity_cycles_eligibility_scope_check
  check (eligibility_scope in ('worldwide','nationality_restricted','residency_restricted','region_restricted','programme_restricted','unknown'));

alter table public.opportunity_cycles
  drop constraint if exists opportunity_cycles_funding_components_array_check;
alter table public.opportunity_cycles
  add constraint opportunity_cycles_funding_components_array_check
  check (jsonb_typeof(funding_components) = 'array');

update public.opportunity_cycles c
set
  academic_levels = coalesce((
    select array_agg(distinct mapped) from (
      select case
        when lower(v) ~ '(ph\.?d|doctoral|doctorate|postdoctoral|master|mmed|mba|postgraduate|graduate)' then 'postgraduate'
        when lower(v) ~ '(bachelor|undergraduate|undergrad|first degree|college)' then 'undergraduate'
        when lower(v) ~ '(secondary|high school|school student)' then 'secondary'
        else null
      end as mapped
      from unnest(coalesce(c.levels, '{}'::text[]) || array[coalesce(c.eligibility->>'level',''), c.title]) v
    ) x where mapped is not null
  ), '{}'::text[]),
  subject_tags = coalesce(nullif(c.fields, '{}'::text[]), '{}'::text[]),
  eligible_nationalities = coalesce((
    select array_agg(distinct upper(country.value))
    from jsonb_array_elements_text(
      case when jsonb_typeof(c.eligibility->'countries')='array' then c.eligibility->'countries' else '[]'::jsonb end
    ) as country(value)
    where country.value ~ '^[A-Za-z]{2}$'
  ), '{}'::text[]),
  eligible_residencies = coalesce((
    select array_agg(distinct v)
    from (
      select c.eligibility->>'residency' as v
      union all select c.eligibility->>'residence'
    ) x where nullif(trim(v),'') is not null
  ), '{}'::text[]),
  eligibility_regions = coalesce((
    select array_agg(distinct v)
    from (
      select c.eligibility->>'geographic_scope' as v
      union all select c.eligibility->>'nationality_and_residence'
    ) x where nullif(trim(v),'') is not null
  ), '{}'::text[]),
  eligibility_scope = case
    when c.eligibility->>'countries'='any'
      or lower(concat_ws(' ',c.eligibility->>'geographic_scope',c.eligibility->>'nationality',c.eligibility->>'applicant_type')) ~ '(worldwide|all nationalit|any nationalit|applicants worldwide)' then 'worldwide'
    when jsonb_typeof(c.eligibility->'countries')='array'
      or nullif(c.eligibility->>'nationality','') is not null
      or nullif(c.eligibility->>'nationality_and_residence','') is not null then 'nationality_restricted'
    when nullif(c.eligibility->>'residency','') is not null
      or nullif(c.eligibility->>'residence','') is not null then 'residency_restricted'
    when nullif(c.eligibility->>'geographic_scope','') is not null then 'region_restricted'
    when nullif(c.eligibility->>'applicant_type','') is not null then 'programme_restricted'
    else 'unknown'
  end,
  funding_components = case
    when jsonb_typeof(c.funding->'coverage')='array' then
      coalesce((select jsonb_agg(jsonb_build_object('component','coverage','value',v))
        from jsonb_array_elements_text(c.funding->'coverage') v), '[]'::jsonb)
    else coalesce((
      select jsonb_agg(jsonb_build_object('component',key,'value',value) order by key)
      from jsonb_each(coalesce(c.funding,'{}'::jsonb))
      where key in ('tuition','living','living_allowance','monthly_allowance','stipend','travel','airfare','insurance','accommodation','visa','research','research_support','equipment','salary','award','amount','cash_amount','support','grant_range','coverage')
    ), '[]'::jsonb)
  end;

create index if not exists opportunity_cycles_academic_levels_gin
  on public.opportunity_cycles using gin (academic_levels);
create index if not exists opportunity_cycles_subject_tags_gin
  on public.opportunity_cycles using gin (subject_tags);
create index if not exists opportunity_cycles_eligible_nationalities_gin
  on public.opportunity_cycles using gin (eligible_nationalities);
create index if not exists opportunity_cycles_eligible_residencies_gin
  on public.opportunity_cycles using gin (eligible_residencies);
create index if not exists opportunity_cycles_eligibility_scope_idx
  on public.opportunity_cycles (eligibility_scope);
create index if not exists opportunity_cycles_funding_components_gin
  on public.opportunity_cycles using gin (funding_components);

create or replace view public.public_verified_opportunity_catalogue as
select
  c.id as cycle_id,
  jsonb_build_object(
    'id', c.legacy_slug,
    'slug', c.legacy_slug,
    'title', c.title,
    'shortTitle', c.title,
    'summary', coalesce(nullif(concat_ws(' · ',
      nullif(array_to_string(c.academic_levels, ', '),''),
      nullif(array_to_string(c.destinations, ', '),''),
      nullif(c.funding->>'type',''),
      nullif(c.funding->>'geographic_scope','')
    ), ''), 'See the official programme page for eligibility, funding and application details.'),
    'provider', case when lower(coalesce(p.name,'')) like '%provider attribution pending%' then null else p.name end,
    'hostCountry', coalesce(nullif(c.host_country,''), 'XX'),
    'destinationNames', to_jsonb(coalesce(c.destinations,'{}'::text[])),
    'levels', to_jsonb(c.academic_levels),
    'fields', case when cardinality(c.subject_tags)>0 then to_jsonb(c.subject_tags) else '["any"]'::jsonb end,
    'funding', case
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'funding_model')) like '%full%' then 'full'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%travel%' then 'travel'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%stipend%' then 'stipend'
      else 'partial'
    end,
    'amountText', coalesce(nullif(concat_ws(' · ',
      nullif(c.funding->>'type',''),
      nullif((select string_agg(value,' · ') from jsonb_array_elements_text(
        case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
      ) value),''),
      nullif(c.funding->>'amount',''),
      nullif(c.funding->>'monthly_allowance',''),
      nullif(c.funding->>'support',''),
      nullif(c.funding->>'travel','')
    ),''),'Funding details are stated on the official programme page.'),
    'fundingComponents', c.funding_components,
    'opens', c.opens_on,
    'deadline', c.deadline,
    'deadlineUnconfirmed', c.deadline is null,
    'eligibleCountries', case
      when c.eligibility_scope='worldwide' then '"any"'::jsonb
      when cardinality(c.eligible_nationalities)>0 then to_jsonb(c.eligible_nationalities)
      else '[]'::jsonb
    end,
    'eligibleNationalities', to_jsonb(c.eligible_nationalities),
    'eligibleResidencies', to_jsonb(c.eligible_residencies),
    'eligibilityRegions', to_jsonb(c.eligibility_regions),
    'eligibilityScope', c.eligibility_scope,
    'eligibilityNote', coalesce(nullif(left((
      select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
        case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
        ' · ' order by e.key)
      from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
      where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null'
    ),1800),''),'Eligibility details are available on the official programme page.'),
    'requirements', coalesce((
      select jsonb_agg(jsonb_build_object('doc','statement',
        'label',case when jsonb_typeof(req.value)='object' then coalesce(req.value->>'label',req.value->>'text',req.value::text) else req.value #>> '{}' end,
        'status','verify'))
      from jsonb_array_elements(case when jsonb_typeof(c.requirements)='array' then c.requirements else '[]'::jsonb end) req(value)
    ), '[]'::jsonb),
    'officialUrl', c.official_url,
    'applicationUrl', c.application_url,
    'lastVerified', coalesce(s.verified_at::date, s.last_reviewed_at::date, current_date)::text,
    'strictVerified', true,
    'sources', coalesce((
      select jsonb_agg(distinct os.url order by os.url)
      from public.opportunity_sources os
      where os.cycle_id=c.id and os.status='active' and os.tier<=2
    ), jsonb_build_array(c.official_url)),
    'type', case
      when lower(c.title) like '%scholar%' then 'scholarship'
      when lower(c.title) like '%fellow%' then 'fellowship'
      when lower(c.title) like '%grant%' then 'grant'
      when lower(c.title) like '%intern%' then 'internship'
      when lower(c.title) like '%research%' then 'research'
      when lower(c.title) like '%accelerator%' then 'accelerator'
      else 'other' end,
    'article', jsonb_build_object(
      'dek', coalesce(nullif(concat_ws(' · ',c.title,
        nullif(array_to_string(c.destinations,', '),''),
        nullif(c.funding->>'type','')),''),c.title),
      'whoFor', jsonb_build_array(coalesce(nullif(left((
        select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
          case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
          ' · ' order by e.key)
        from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
        where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null'
      ),1200),''),'See the official eligibility requirements.')),
      'whatYouGet', coalesce(nullif(concat_ws(' · ',c.funding->>'type',
        (select string_agg(value,' · ') from jsonb_array_elements_text(
          case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
        ) value),
        c.funding->>'amount',c.funding->>'support'),''),'See official funding terms.'),
      'howToApply', jsonb_build_array(
        'Review the current eligibility, funding and deadline on the official provider page.',
        'Use the official application route shown on this page and submit before the published deadline.'
      )
    ),
    'domain', jsonb_build_object('cycleId',c.id,'legacySlug',c.legacy_slug,'programmeId',p.id,'programmeSlug',p.slug,'providerId',p.provider_id)
  ) as record
from public.opportunity_cycles c
join public.opportunity_cycle_editorial_state s on s.cycle_id=c.id
join public.opportunity_programmes p on p.id=c.programme_id
where s.strict_verified is true
  and c.status='live'
  and (c.deadline is null or c.deadline >= current_date)
  and c.official_url like 'https://%'
  and c.legacy_slug is not null;

grant select on public.public_verified_opportunity_catalogue to anon, authenticated;

commit;

  ), '{}'::text[]),
  eligible_residencies = coalesce((
    select array_agg(distinct v)
    from (
      select c.eligibility->>'residency' as v
      union all select c.eligibility->>'residence'
    ) x where nullif(trim(v),'') is not null
  ), '{}'::text[]),
  eligibility_regions = coalesce((
    select array_agg(distinct v)
    from (
      select c.eligibility->>'geographic_scope' as v
      union all select c.eligibility->>'nationality_and_residence'
    ) x where nullif(trim(v),'') is not null
  ), '{}'::text[]),
  eligibility_scope = case
    when c.eligibility->>'countries'='any'
      or lower(concat_ws(' ',c.eligibility->>'geographic_scope',c.eligibility->>'nationality',c.eligibility->>'applicant_type')) ~ '(worldwide|all nationalit|any nationalit|applicants worldwide)' then 'worldwide'
    when jsonb_typeof(c.eligibility->'countries')='array'
      or nullif(c.eligibility->>'nationality','') is not null
      or nullif(c.eligibility->>'nationality_and_residence','') is not null then 'nationality_restricted'
    when nullif(c.eligibility->>'residency','') is not null
      or nullif(c.eligibility->>'residence','') is not null then 'residency_restricted'
    when nullif(c.eligibility->>'geographic_scope','') is not null then 'region_restricted'
    when nullif(c.eligibility->>'applicant_type','') is not null then 'programme_restricted'
    else 'unknown'
  end,
  funding_components = case
    when jsonb_typeof(c.funding->'coverage')='array' then
      coalesce((select jsonb_agg(jsonb_build_object('component','coverage','value',v))
        from jsonb_array_elements_text(c.funding->'coverage') v), '[]'::jsonb)
    else coalesce((
      select jsonb_agg(jsonb_build_object('component',key,'value',value) order by key)
      from jsonb_each(coalesce(c.funding,'{}'::jsonb))
      where key in ('tuition','living','living_allowance','monthly_allowance','stipend','travel','airfare','insurance','accommodation','visa','research','research_support','equipment','salary','award','amount','cash_amount','support','grant_range','coverage')
    ), '[]'::jsonb)
  end;

create index if not exists opportunity_cycles_academic_levels_gin
  on public.opportunity_cycles using gin (academic_levels);
create index if not exists opportunity_cycles_subject_tags_gin
  on public.opportunity_cycles using gin (subject_tags);
create index if not exists opportunity_cycles_eligible_nationalities_gin
  on public.opportunity_cycles using gin (eligible_nationalities);
create index if not exists opportunity_cycles_eligible_residencies_gin
  on public.opportunity_cycles using gin (eligible_residencies);
create index if not exists opportunity_cycles_eligibility_scope_idx
  on public.opportunity_cycles (eligibility_scope);
create index if not exists opportunity_cycles_funding_components_gin
  on public.opportunity_cycles using gin (funding_components);

create or replace view public.public_verified_opportunity_catalogue as
select
  c.id as cycle_id,
  jsonb_build_object(
    'id', c.legacy_slug,
    'slug', c.legacy_slug,
    'title', c.title,
    'shortTitle', c.title,
    'summary', coalesce(nullif(concat_ws(' · ',
      nullif(array_to_string(c.academic_levels, ', '),''),
      nullif(array_to_string(c.destinations, ', '),''),
      nullif(c.funding->>'type',''),
      nullif(c.funding->>'geographic_scope','')
    ), ''), 'See the official programme page for eligibility, funding and application details.'),
    'provider', case when lower(coalesce(p.name,'')) like '%provider attribution pending%' then null else p.name end,
    'hostCountry', coalesce(nullif(c.host_country,''), 'XX'),
    'destinationNames', to_jsonb(coalesce(c.destinations,'{}'::text[])),
    'levels', to_jsonb(c.academic_levels),
    'fields', case when cardinality(c.subject_tags)>0 then to_jsonb(c.subject_tags) else '["any"]'::jsonb end,
    'funding', case
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'funding_model')) like '%full%' then 'full'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%travel%' then 'travel'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%stipend%' then 'stipend'
      else 'partial'
    end,
    'amountText', coalesce(nullif(concat_ws(' · ',
      nullif(c.funding->>'type',''),
      nullif((select string_agg(value,' · ') from jsonb_array_elements_text(
        case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
      ) value),''),
      nullif(c.funding->>'amount',''),
      nullif(c.funding->>'monthly_allowance',''),
      nullif(c.funding->>'support',''),
      nullif(c.funding->>'travel','')
    ),''),'Funding details are stated on the official programme page.'),
    'fundingComponents', c.funding_components,
    'opens', c.opens_on,
    'deadline', c.deadline,
    'deadlineUnconfirmed', c.deadline is null,
    'eligibleCountries', case
      when c.eligibility_scope='worldwide' then '"any"'::jsonb
      when cardinality(c.eligible_nationalities)>0 then to_jsonb(c.eligible_nationalities)
      else '[]'::jsonb
    end,
    'eligibleNationalities', to_jsonb(c.eligible_nationalities),
    'eligibleResidencies', to_jsonb(c.eligible_residencies),
    'eligibilityRegions', to_jsonb(c.eligibility_regions),
    'eligibilityScope', c.eligibility_scope,
    'eligibilityNote', coalesce(nullif(left((
      select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
        case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
        ' · ' order by e.key)
      from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
      where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null'
    ),1800),''),'Eligibility details are available on the official programme page.'),
    'requirements', coalesce((
      select jsonb_agg(jsonb_build_object('doc','statement',
        'label',case when jsonb_typeof(req.value)='object' then coalesce(req.value->>'label',req.value->>'text',req.value::text) else req.value #>> '{}' end,
        'status','verify'))
      from jsonb_array_elements(case when jsonb_typeof(c.requirements)='array' then c.requirements else '[]'::jsonb end) req(value)
    ), '[]'::jsonb),
    'officialUrl', c.official_url,
    'applicationUrl', c.application_url,
    'lastVerified', coalesce(s.verified_at::date, s.last_reviewed_at::date, current_date)::text,
    'strictVerified', true,
    'sources', coalesce((
      select jsonb_agg(distinct os.url order by os.url)
      from public.opportunity_sources os
      where os.cycle_id=c.id and os.status='active' and os.tier<=2
    ), jsonb_build_array(c.official_url)),
    'type', case
      when lower(c.title) like '%scholar%' then 'scholarship'
      when lower(c.title) like '%fellow%' then 'fellowship'
      when lower(c.title) like '%grant%' then 'grant'
      when lower(c.title) like '%intern%' then 'internship'
      when lower(c.title) like '%research%' then 'research'
      when lower(c.title) like '%accelerator%' then 'accelerator'
      else 'other' end,
    'article', jsonb_build_object(
      'dek', coalesce(nullif(concat_ws(' · ',c.title,
        nullif(array_to_string(c.destinations,', '),''),
        nullif(c.funding->>'type','')),''),c.title),
      'whoFor', jsonb_build_array(coalesce(nullif(left((
        select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
          case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
          ' · ' order by e.key)
        from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
        where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null'
      ),1200),''),'See the official eligibility requirements.')),
      'whatYouGet', coalesce(nullif(concat_ws(' · ',c.funding->>'type',
        (select string_agg(value,' · ') from jsonb_array_elements_text(
          case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
        ) value),
        c.funding->>'amount',c.funding->>'support'),''),'See official funding terms.'),
      'howToApply', jsonb_build_array(
        'Review the current eligibility, funding and deadline on the official provider page.',
        'Use the official application route shown on this page and submit before the published deadline.'
      )
    ),
    'domain', jsonb_build_object('cycleId',c.id,'legacySlug',c.legacy_slug,'programmeId',p.id,'programmeSlug',p.slug,'providerId',p.provider_id)
  ) as record
from public.opportunity_cycles c
join public.opportunity_cycle_editorial_state s on s.cycle_id=c.id
join public.opportunity_programmes p on p.id=c.programme_id
where s.strict_verified is true
  and c.status='live'
  and (c.deadline is null or c.deadline >= current_date)
  and c.official_url like 'https://%'
  and c.legacy_slug is not null;

grant select on public.public_verified_opportunity_catalogue to anon, authenticated;

commit;

  ), '{}'::text[]),
  eligible_residencies = coalesce((
    select array_agg(distinct v)
    from (
      select c.eligibility->>'residency' as v
      union all select c.eligibility->>'residence'
    ) x where nullif(trim(v),'') is not null
  ), '{}'::text[]),
  eligibility_regions = coalesce((
    select array_agg(distinct v)
    from (
      select c.eligibility->>'geographic_scope' as v
      union all select c.eligibility->>'nationality_and_residence'
    ) x where nullif(trim(v),'') is not null
  ), '{}'::text[]),
  eligibility_scope = case
    when c.eligibility->>'countries'='any'
      or lower(concat_ws(' ',c.eligibility->>'geographic_scope',c.eligibility->>'nationality',c.eligibility->>'applicant_type')) ~ '(worldwide|all nationalit|any nationalit|applicants worldwide)' then 'worldwide'
    when jsonb_typeof(c.eligibility->'countries')='array'
      or nullif(c.eligibility->>'nationality','') is not null
      or nullif(c.eligibility->>'nationality_and_residence','') is not null then 'nationality_restricted'
    when nullif(c.eligibility->>'residency','') is not null
      or nullif(c.eligibility->>'residence','') is not null then 'residency_restricted'
    when nullif(c.eligibility->>'geographic_scope','') is not null then 'region_restricted'
    when nullif(c.eligibility->>'applicant_type','') is not null then 'programme_restricted'
    else 'unknown'
  end,
  funding_components = case
    when jsonb_typeof(c.funding->'coverage')='array' then
      coalesce((select jsonb_agg(jsonb_build_object('component','coverage','value',v))
        from jsonb_array_elements_text(c.funding->'coverage') v), '[]'::jsonb)
    else coalesce((
      select jsonb_agg(jsonb_build_object('component',key,'value',value) order by key)
      from jsonb_each(coalesce(c.funding,'{}'::jsonb))
      where key in ('tuition','living','living_allowance','monthly_allowance','stipend','travel','airfare','insurance','accommodation','visa','research','research_support','equipment','salary','award','amount','cash_amount','support','grant_range','coverage')
    ), '[]'::jsonb)
  end;

create index if not exists opportunity_cycles_academic_levels_gin
  on public.opportunity_cycles using gin (academic_levels);
create index if not exists opportunity_cycles_subject_tags_gin
  on public.opportunity_cycles using gin (subject_tags);
create index if not exists opportunity_cycles_eligible_nationalities_gin
  on public.opportunity_cycles using gin (eligible_nationalities);
create index if not exists opportunity_cycles_eligible_residencies_gin
  on public.opportunity_cycles using gin (eligible_residencies);
create index if not exists opportunity_cycles_eligibility_scope_idx
  on public.opportunity_cycles (eligibility_scope);
create index if not exists opportunity_cycles_funding_components_gin
  on public.opportunity_cycles using gin (funding_components);

create or replace view public.public_verified_opportunity_catalogue as
select
  c.id as cycle_id,
  jsonb_build_object(
    'id', c.legacy_slug,
    'slug', c.legacy_slug,
    'title', c.title,
    'shortTitle', c.title,
    'summary', coalesce(nullif(concat_ws(' · ',
      nullif(array_to_string(c.academic_levels, ', '),''),
      nullif(array_to_string(c.destinations, ', '),''),
      nullif(c.funding->>'type',''),
      nullif(c.funding->>'geographic_scope','')
    ), ''), 'See the official programme page for eligibility, funding and application details.'),
    'provider', case when lower(coalesce(p.name,'')) like '%provider attribution pending%' then null else p.name end,
    'hostCountry', coalesce(nullif(c.host_country,''), 'XX'),
    'destinationNames', to_jsonb(coalesce(c.destinations,'{}'::text[])),
    'levels', to_jsonb(c.academic_levels),
    'fields', case when cardinality(c.subject_tags)>0 then to_jsonb(c.subject_tags) else '["any"]'::jsonb end,
    'funding', case
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'funding_model')) like '%full%' then 'full'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%travel%' then 'travel'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%stipend%' then 'stipend'
      else 'partial'
    end,
    'amountText', coalesce(nullif(concat_ws(' · ',
      nullif(c.funding->>'type',''),
      nullif((select string_agg(value,' · ') from jsonb_array_elements_text(
        case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
      ) value),''),
      nullif(c.funding->>'amount',''),
      nullif(c.funding->>'monthly_allowance',''),
      nullif(c.funding->>'support',''),
      nullif(c.funding->>'travel','')
    ),''),'Funding details are stated on the official programme page.'),
    'fundingComponents', c.funding_components,
    'opens', c.opens_on,
    'deadline', c.deadline,
    'deadlineUnconfirmed', c.deadline is null,
    'eligibleCountries', case
      when c.eligibility_scope='worldwide' then '"any"'::jsonb
      when cardinality(c.eligible_nationalities)>0 then to_jsonb(c.eligible_nationalities)
      else '[]'::jsonb
    end,
    'eligibleNationalities', to_jsonb(c.eligible_nationalities),
    'eligibleResidencies', to_jsonb(c.eligible_residencies),
    'eligibilityRegions', to_jsonb(c.eligibility_regions),
    'eligibilityScope', c.eligibility_scope,
    'eligibilityNote', coalesce(nullif(left((
      select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
        case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
        ' · ' order by e.key)
      from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
      where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null'
    ),1800),''),'Eligibility details are available on the official programme page.'),
    'requirements', coalesce((
      select jsonb_agg(jsonb_build_object('doc','statement',
        'label',case when jsonb_typeof(req.value)='object' then coalesce(req.value->>'label',req.value->>'text',req.value::text) else req.value #>> '{}' end,
        'status','verify'))
      from jsonb_array_elements(case when jsonb_typeof(c.requirements)='array' then c.requirements else '[]'::jsonb end) req(value)
    ), '[]'::jsonb),
    'officialUrl', c.official_url,
    'applicationUrl', c.application_url,
    'lastVerified', coalesce(s.verified_at::date, s.last_reviewed_at::date, current_date)::text,
    'strictVerified', true,
    'sources', coalesce((
      select jsonb_agg(distinct os.url order by os.url)
      from public.opportunity_sources os
      where os.cycle_id=c.id and os.status='active' and os.tier<=2
    ), jsonb_build_array(c.official_url)),
    'type', case
      when lower(c.title) like '%scholar%' then 'scholarship'
      when lower(c.title) like '%fellow%' then 'fellowship'
      when lower(c.title) like '%grant%' then 'grant'
      when lower(c.title) like '%intern%' then 'internship'
      when lower(c.title) like '%research%' then 'research'
      when lower(c.title) like '%accelerator%' then 'accelerator'
      else 'other' end,
    'article', jsonb_build_object(
      'dek', coalesce(nullif(concat_ws(' · ',c.title,
        nullif(array_to_string(c.destinations,', '),''),
        nullif(c.funding->>'type','')),''),c.title),
      'whoFor', jsonb_build_array(coalesce(nullif(left((
        select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
          case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
          ' · ' order by e.key)
        from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
        where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null'
      ),1200),''),'See the official eligibility requirements.')),
      'whatYouGet', coalesce(nullif(concat_ws(' · ',c.funding->>'type',
        (select string_agg(value,' · ') from jsonb_array_elements_text(
          case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
        ) value),
        c.funding->>'amount',c.funding->>'support'),''),'See official funding terms.'),
      'howToApply', jsonb_build_array(
        'Review the current eligibility, funding and deadline on the official provider page.',
        'Use the official application route shown on this page and submit before the published deadline.'
      )
    ),
    'domain', jsonb_build_object('cycleId',c.id,'legacySlug',c.legacy_slug,'programmeId',p.id,'programmeSlug',p.slug,'providerId',p.provider_id)
  ) as record
from public.opportunity_cycles c
join public.opportunity_cycle_editorial_state s on s.cycle_id=c.id
join public.opportunity_programmes p on p.id=c.programme_id
where s.strict_verified is true
  and c.status='live'
  and (c.deadline is null or c.deadline >= current_date)
  and c.official_url like 'https://%'
  and c.legacy_slug is not null;

grant select on public.public_verified_opportunity_catalogue to anon, authenticated;

commit;

  ), '{}'::text[]),
  eligible_residencies = coalesce((
    select array_agg(distinct v)
    from (
      select c.eligibility->>'residency' as v
      union all select c.eligibility->>'residence'
    ) x where nullif(trim(v),'') is not null
  ), '{}'::text[]),
  eligibility_regions = coalesce((
    select array_agg(distinct v)
    from (
      select c.eligibility->>'geographic_scope' as v
      union all select c.eligibility->>'nationality_and_residence'
    ) x where nullif(trim(v),'') is not null
  ), '{}'::text[]),
  eligibility_scope = case
    when c.eligibility->>'countries'='any'
      or lower(concat_ws(' ',c.eligibility->>'geographic_scope',c.eligibility->>'nationality',c.eligibility->>'applicant_type')) ~ '(worldwide|all nationalit|any nationalit|applicants worldwide)' then 'worldwide'
    when jsonb_typeof(c.eligibility->'countries')='array'
      or nullif(c.eligibility->>'nationality','') is not null
      or nullif(c.eligibility->>'nationality_and_residence','') is not null then 'nationality_restricted'
    when nullif(c.eligibility->>'residency','') is not null
      or nullif(c.eligibility->>'residence','') is not null then 'residency_restricted'
    when nullif(c.eligibility->>'geographic_scope','') is not null then 'region_restricted'
    when nullif(c.eligibility->>'applicant_type','') is not null then 'programme_restricted'
    else 'unknown'
  end,
  funding_components = case
    when jsonb_typeof(c.funding->'coverage')='array' then
      coalesce((select jsonb_agg(jsonb_build_object('component','coverage','value',v))
        from jsonb_array_elements_text(c.funding->'coverage') v), '[]'::jsonb)
    else coalesce((
      select jsonb_agg(jsonb_build_object('component',key,'value',value) order by key)
      from jsonb_each(coalesce(c.funding,'{}'::jsonb))
      where key in ('tuition','living','living_allowance','monthly_allowance','stipend','travel','airfare','insurance','accommodation','visa','research','research_support','equipment','salary','award','amount','cash_amount','support','grant_range','coverage')
    ), '[]'::jsonb)
  end;

create index if not exists opportunity_cycles_academic_levels_gin
  on public.opportunity_cycles using gin (academic_levels);
create index if not exists opportunity_cycles_subject_tags_gin
  on public.opportunity_cycles using gin (subject_tags);
create index if not exists opportunity_cycles_eligible_nationalities_gin
  on public.opportunity_cycles using gin (eligible_nationalities);
create index if not exists opportunity_cycles_eligible_residencies_gin
  on public.opportunity_cycles using gin (eligible_residencies);
create index if not exists opportunity_cycles_eligibility_scope_idx
  on public.opportunity_cycles (eligibility_scope);
create index if not exists opportunity_cycles_funding_components_gin
  on public.opportunity_cycles using gin (funding_components);

create or replace view public.public_verified_opportunity_catalogue as
select
  c.id as cycle_id,
  jsonb_build_object(
    'id', c.legacy_slug,
    'slug', c.legacy_slug,
    'title', c.title,
    'shortTitle', c.title,
    'summary', coalesce(nullif(concat_ws(' · ',
      nullif(array_to_string(c.academic_levels, ', '),''),
      nullif(array_to_string(c.destinations, ', '),''),
      nullif(c.funding->>'type',''),
      nullif(c.funding->>'geographic_scope','')
    ), ''), 'See the official programme page for eligibility, funding and application details.'),
    'provider', case when lower(coalesce(p.name,'')) like '%provider attribution pending%' then null else p.name end,
    'hostCountry', coalesce(nullif(c.host_country,''), 'XX'),
    'destinationNames', to_jsonb(coalesce(c.destinations,'{}'::text[])),
    'levels', to_jsonb(c.academic_levels),
    'fields', case when cardinality(c.subject_tags)>0 then to_jsonb(c.subject_tags) else '["any"]'::jsonb end,
    'funding', case
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'funding_model')) like '%full%' then 'full'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%travel%' then 'travel'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%stipend%' then 'stipend'
      else 'partial'
    end,
    'amountText', coalesce(nullif(concat_ws(' · ',
      nullif(c.funding->>'type',''),
      nullif((select string_agg(value,' · ') from jsonb_array_elements_text(
        case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
      ) value),''),
      nullif(c.funding->>'amount',''),
      nullif(c.funding->>'monthly_allowance',''),
      nullif(c.funding->>'support',''),
      nullif(c.funding->>'travel','')
    ),''),'Funding details are stated on the official programme page.'),
    'fundingComponents', c.funding_components,
    'opens', c.opens_on,
    'deadline', c.deadline,
    'deadlineUnconfirmed', c.deadline is null,
    'eligibleCountries', case
      when c.eligibility_scope='worldwide' then '"any"'::jsonb
      when cardinality(c.eligible_nationalities)>0 then to_jsonb(c.eligible_nationalities)
      else '[]'::jsonb
    end,
    'eligibleNationalities', to_jsonb(c.eligible_nationalities),
    'eligibleResidencies', to_jsonb(c.eligible_residencies),
    'eligibilityRegions', to_jsonb(c.eligibility_regions),
    'eligibilityScope', c.eligibility_scope,
    'eligibilityNote', coalesce(nullif(left((
      select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
        case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
        ' · ' order by e.key)
      from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
      where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null'
    ),1800),''),'Eligibility details are available on the official programme page.'),
    'requirements', coalesce((
      select jsonb_agg(jsonb_build_object('doc','statement',
        'label',case when jsonb_typeof(req.value)='object' then coalesce(req.value->>'label',req.value->>'text',req.value::text) else req.value #>> '{}' end,
        'status','verify'))
      from jsonb_array_elements(case when jsonb_typeof(c.requirements)='array' then c.requirements else '[]'::jsonb end) req(value)
    ), '[]'::jsonb),
    'officialUrl', c.official_url,
    'applicationUrl', c.application_url,
    'lastVerified', coalesce(s.verified_at::date, s.last_reviewed_at::date, current_date)::text,
    'strictVerified', true,
    'sources', coalesce((
      select jsonb_agg(distinct os.url order by os.url)
      from public.opportunity_sources os
      where os.cycle_id=c.id and os.status='active' and os.tier<=2
    ), jsonb_build_array(c.official_url)),
    'type', case
      when lower(c.title) like '%scholar%' then 'scholarship'
      when lower(c.title) like '%fellow%' then 'fellowship'
      when lower(c.title) like '%grant%' then 'grant'
      when lower(c.title) like '%intern%' then 'internship'
      when lower(c.title) like '%research%' then 'research'
      when lower(c.title) like '%accelerator%' then 'accelerator'
      else 'other' end,
    'article', jsonb_build_object(
      'dek', coalesce(nullif(concat_ws(' · ',c.title,
        nullif(array_to_string(c.destinations,', '),''),
        nullif(c.funding->>'type','')),''),c.title),
      'whoFor', jsonb_build_array(coalesce(nullif(left((
        select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
          case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
          ' · ' order by e.key)
        from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
        where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null'
      ),1200),''),'See the official eligibility requirements.')),
      'whatYouGet', coalesce(nullif(concat_ws(' · ',c.funding->>'type',
        (select string_agg(value,' · ') from jsonb_array_elements_text(
          case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
        ) value),
        c.funding->>'amount',c.funding->>'support'),''),'See official funding terms.'),
      'howToApply', jsonb_build_array(
        'Review the current eligibility, funding and deadline on the official provider page.',
        'Use the official application route shown on this page and submit before the published deadline.'
      )
    ),
    'domain', jsonb_build_object('cycleId',c.id,'legacySlug',c.legacy_slug,'programmeId',p.id,'programmeSlug',p.slug,'providerId',p.provider_id)
  ) as record
from public.opportunity_cycles c
join public.opportunity_cycle_editorial_state s on s.cycle_id=c.id
join public.opportunity_programmes p on p.id=c.programme_id
where s.strict_verified is true
  and c.status='live'
  and (c.deadline is null or c.deadline >= current_date)
  and c.official_url like 'https://%'
  and c.legacy_slug is not null;

grant select on public.public_verified_opportunity_catalogue to anon, authenticated;

commit;
