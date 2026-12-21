-- Improve the public opportunity projection, canonical programme URLs and first-party funnel attribution.
begin;

alter table public.signup_attribution
  add column if not exists first_session_id text,
  add column if not exists last_session_id text;

alter table public.signup_attribution
  drop constraint if exists signup_attribution_first_session_id_check;
alter table public.signup_attribution
  add constraint signup_attribution_first_session_id_check
  check (first_session_id is null or first_session_id ~ '^[A-Za-z0-9_-]{16,64}$');

alter table public.signup_attribution
  drop constraint if exists signup_attribution_last_session_id_check;
alter table public.signup_attribution
  add constraint signup_attribution_last_session_id_check
  check (last_session_id is null or last_session_id ~ '^[A-Za-z0-9_-]{16,64}$');

-- The REPLAY intake row is the same 2027 programme already in the catalogue.
-- Attach the additional verified application portal to the canonical programme instead of creating a duplicate URL.
update public.opportunity_cycles
set programme_id = 'programme:replay-erasmus-mundus-game-design-consortium:replay-erasmus-mundus-game-design-2027'
where id = 'cycle:research-intake-200-047-replay-erasmus-mundus-game-design-2027';

update public.opportunity_cycles
set application_url = 'https://mundus.ulusofona.pt/', updated_at = now()
where id = 'cycle:replay-erasmus-mundus-game-design-2027'
  and application_url = official_url;

-- Remove internal batch prefixes from public programme slugs. The old legacy slugs remain available as aliases.
update public.opportunity_programmes p
set slug = regexp_replace(p.slug, '^research-intake-200-[0-9]{3}-', '')
where p.slug ~ '^research-intake-200-[0-9]{3}-'
  and exists (select 1 from public.opportunity_cycles c where c.programme_id=p.id)
  and not exists (
    select 1 from public.opportunity_programmes other
    where other.slug = regexp_replace(p.slug, '^research-intake-200-[0-9]{3}-', '')
      and other.id <> p.id
  );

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
      nullif(c.eligibility->>'geographic_scope','')
    ), ''), 'See the official programme page for eligibility, funding and application details.'),
    'provider', case when provider.slug='research-intake-pending' or lower(coalesce(provider.name,'')) like '%provider attribution pending%' then null else provider.name end,
    'hostCountry', coalesce(nullif(c.host_country,''), 'XX'),
    'destinationNames', to_jsonb(coalesce(c.destinations,'{}'::text[])),
    'levels', to_jsonb(c.academic_levels),
    'fields', case when cardinality(c.subject_tags)>0 then to_jsonb(c.subject_tags) else '["any"]'::jsonb end,
    'funding', case
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'funding_model')) like '%full%' then 'full'
      when jsonb_typeof(c.funding->'coverage')='array'
        and exists (select 1 from jsonb_array_elements_text(c.funding->'coverage') coverage(value) where lower(coverage.value) like '%tuition%')
        and exists (select 1 from jsonb_array_elements_text(c.funding->'coverage') coverage(value) where lower(coverage.value) ~ '(living|stipend|maintenance|allowance)') then 'full'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%travel%' then 'travel'
      when lower(concat_ws(' ',c.funding->>'award_type',c.funding->>'type',c.funding->>'support')) like '%stipend%' then 'stipend'
      else 'partial'
    end,
    'amountText', coalesce(nullif(concat_ws(' · ',
      nullif(c.funding->>'type',''),
      nullif((select string_agg(coverage.value,' · ') from jsonb_array_elements_text(
        case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
      ) coverage(value)),''),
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
      when jsonb_typeof(c.eligibility->'countries')='array' then c.eligibility->'countries'
      when cardinality(c.eligible_nationalities)>0 then to_jsonb(c.eligible_nationalities)
      else '[]'::jsonb
    end,
    'eligibleNationalities', to_jsonb(c.eligible_nationalities),
    'eligibleResidencies', to_jsonb(c.eligible_residencies),
    'eligibilityRegions', to_jsonb(c.eligibility_regions),
    'eligibilityScope', c.eligibility_scope,
    'eligibilityNote', coalesce(nullif(left(concat_ws(' · ',
      case when jsonb_typeof(c.eligibility->'countries')='array'
        then 'Eligible countries: ' || (select string_agg(coverage.value, ', ') from jsonb_array_elements_text(c.eligibility->'countries') coverage(value))
        else null end,
      (select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
        case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
        ' · ' order by e.key)
       from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
       where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null')
    ),1800),''),'Eligibility details are available on the official programme page.'),
    'requirements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'doc', case
          when lower(label) ~ '(recommendation|reference)' then 'recommendation'
          when lower(label) ~ '(transcript|academic record|grade report)' then 'transcript'
          when lower(label) ~ '(passport|national id|identity document)' then 'passport'
          when lower(label) ~ '(english|ielts|toefl|language test)' then 'english-test'
          when lower(label) ~ '(curriculum vitae|resume|\\bcv\\b)' then 'cv'
          when lower(label) ~ '(personal statement|statement of purpose|motivation letter|essay)' then 'statement'
          when lower(label) ~ '(research proposal|project proposal)' then 'research-proposal'
          when lower(label) ~ '(proof of funds|bank statement)' then 'proof-of-funds'
          when lower(label) ~ '(admission letter|offer letter)' then 'admission-letter'
          when lower(label) ~ '(student id|student card)' then 'student-id'
          else 'other'
        end,
        'label', label,
        'status','confirmed'
      ))
      from (
        select case when jsonb_typeof(req.value)='object'
          then coalesce(req.value->>'label',req.value->>'text',req.value::text)
          else req.value #>> '{}' end as label
        from jsonb_array_elements(case when jsonb_typeof(c.requirements)='array' then c.requirements else '[]'::jsonb end) req(value)
      ) requirements
    ), '[]'::jsonb),
    'officialUrl', c.official_url,
    'applicationUrl', c.application_url,
    'lastVerified', coalesce(s.verified_at::date, s.last_reviewed_at::date, c.updated_at::date)::text,
    'createdAt', c.created_at::date::text,
    'updatedAt', c.updated_at::date::text,
    'strictVerified', true,
    'sources', coalesce((
      select jsonb_agg(distinct os.url order by os.url)
      from public.opportunity_sources os
      where os.cycle_id=c.id and os.status='active' and os.tier<=2
    ), jsonb_build_array(c.official_url)),
    'type', case
      when lower(c.title) like '%fellow%' then 'fellowship'
      when lower(c.title) like '%grant%' then 'grant'
      when lower(c.title) like '%intern%' then 'internship'
      when lower(c.title) like '%competition%' or lower(c.title) like '%challenge%' then 'competition'
      when lower(c.title) like '%scholar%' or lower(c.title) like '%studentship%' then 'scholarship'
      when lower(c.title) like '%research%' then 'research'
      when lower(c.title) like '%accelerator%' then 'accelerator'
      when p.kind='research_opportunity' then 'research'
      when p.kind='graduate_programme' then 'graduate_program'
      when p.kind in ('scholarship','fellowship','internship','competition','research','graduate_program','grant','apprenticeship','traineeship','accelerator','job') then p.kind
      else 'other' end,
    'article', jsonb_build_object(
      'dek', coalesce(nullif(concat_ws(' · ',c.title,
        nullif(array_to_string(c.destinations,', '),''),
        nullif(c.funding->>'type','')),''),c.title),
      'whoFor', jsonb_build_array(coalesce(nullif(left(concat_ws(' · ',
        case when jsonb_typeof(c.eligibility->'countries')='array'
          then 'Eligible countries: ' || (select string_agg(coverage.value, ', ') from jsonb_array_elements_text(c.eligibility->'countries') coverage(value))
          else null end,
        (select string_agg(initcap(replace(e.key,'_',' ')) || ': ' ||
          case when jsonb_typeof(e.value)='string' then e.value #>> '{}' else e.value::text end,
          ' · ' order by e.key)
         from jsonb_each(coalesce(c.eligibility,'{}'::jsonb)) e
         where e.key not in ('countries','minCgpa') and jsonb_typeof(e.value)<>'null')
      ),1200),''),'See the official eligibility requirements.')),
      'whatYouGet', coalesce(nullif(concat_ws(' · ',c.funding->>'type',
        (select string_agg(coverage.value,' · ') from jsonb_array_elements_text(
          case when jsonb_typeof(c.funding->'coverage')='array' then c.funding->'coverage' else '[]'::jsonb end
        ) coverage(value)),
        c.funding->>'amount',c.funding->>'support'),''),'See official funding terms.'),
      'howToApply', jsonb_build_array(
        'Review the current eligibility, funding and deadline on the official programme information page.',
        'Submit through the official application route shown on this page before the published deadline.'
      )
    ),
    'domain', jsonb_build_object(
      'cycleId',c.id,
      'cycleKey',c.cycle_key,
      'legacySlug',c.legacy_slug,
      'programmeId',p.id,
      'programmeSlug',p.slug,
      'providerId',provider.id,
      'providerSlug',provider.slug,
      'kind',case
        when lower(c.title) like '%fellow%' then 'fellowship'
        when lower(c.title) like '%grant%' then 'grant'
        when lower(c.title) like '%intern%' then 'internship'
        when lower(c.title) like '%competition%' or lower(c.title) like '%challenge%' then 'competition'
        when lower(c.title) like '%scholar%' or lower(c.title) like '%studentship%' then 'scholarship'
        when lower(c.title) like '%research%' then 'research_opportunity'
        when lower(c.title) like '%accelerator%' then 'accelerator'
        when p.kind='research' then 'research_opportunity'
        when p.kind='graduate_program' then 'graduate_programme'
        when p.kind in ('scholarship','bursary','fellowship','grant','award','competition','internship','graduate_programme','traineeship','apprenticeship','job','accelerator','research_opportunity','exchange','training','conference') then p.kind
        else 'other' end
    )
  ) as record
from public.opportunity_cycles c
join public.opportunity_cycle_editorial_state s on s.cycle_id=c.id
join public.opportunity_programmes p on p.id=c.programme_id
join public.opportunity_providers provider on provider.id=p.provider_id
where s.strict_verified is true
  and c.status='live'
  and (c.deadline is null or c.deadline >= current_date)
  and c.official_url like 'https://%'
  and c.legacy_slug is not null;

grant select on public.public_verified_opportunity_catalogue to anon, authenticated;

commit;