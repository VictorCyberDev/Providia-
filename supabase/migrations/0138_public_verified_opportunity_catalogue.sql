-- Public, read-only feed for M3-strictly-verified opportunities.
-- The view exposes only fields required by the public opportunity renderer.
-- It is intentionally runtime-backed: adding/verifying a cycle changes the public catalogue
-- without rebuilding or redeploying the Next.js application.

create or replace view public.public_verified_opportunity_catalogue as
select
  c.id as cycle_id,
  jsonb_build_object(
    'id', c.legacy_slug,
    'slug', c.legacy_slug,
    'title', c.title,
    'shortTitle', c.title,
    'summary', coalesce(nullif(concat_ws(' · ', c.eligibility->>'level', c.eligibility->>'geographic_scope', c.funding->>'coverage'), ''), 'See the official programme page for eligibility, funding and application details.'),
    'provider', p.name,
    'hostCountry', coalesce(nullif(c.host_country,''), 'XX'),
    'levels', case when cardinality(c.levels)>0 then to_jsonb(c.levels)
      when lower(coalesce(c.eligibility->>'level','')) ~ '(master|postgrad|phd|doctoral)' then '["postgraduate"]'::jsonb
      when lower(coalesce(c.eligibility->>'level','')) ~ '(bachelor|undergrad)' then '["undergraduate"]'::jsonb
      else '["undergraduate","postgraduate"]'::jsonb end,
    'fields', case when cardinality(c.fields)>0 then to_jsonb(c.fields) else '["any"]'::jsonb end,
    'funding', case when lower(coalesce(c.funding->>'award_type','')) like '%full%' then 'full'
      when lower(coalesce(c.funding->>'award_type','')) like '%travel%' then 'travel'
      when lower(coalesce(c.funding->>'award_type','')) like '%stipend%' then 'stipend'
      else 'partial' end,
    'amountText', coalesce(nullif(concat_ws(' · ', c.funding->>'amount', c.funding->>'coverage', c.funding->>'award_type'), ''), 'Funding details are stated on the official programme page.'),
    'opens', c.opens_on,
    'deadline', c.deadline,
    'deadlineUnconfirmed', c.deadline is null,
    'eligibleCountries', case
      when jsonb_typeof(c.eligibility->'countries')='array' then c.eligibility->'countries'
      when c.eligibility->>'countries'='any' then '"any"'::jsonb
      else '"any"'::jsonb end,
    'eligibilityNote', coalesce(nullif(concat_ws(' · ',c.eligibility->>'academic',c.eligibility->>'geographic_scope',c.eligibility->>'note'),''),'See official eligibility requirements.'),
    'requirements', coalesce((select jsonb_agg(jsonb_build_object('doc','statement','label',req.value,'status','verify')) from jsonb_array_elements_text(case when jsonb_typeof(c.requirements)='array' then c.requirements else '[]'::jsonb end) req(value)), '[]'::jsonb),
    'officialUrl', c.official_url,
    'applicationUrl', c.application_url,
    'lastVerified', coalesce(s.verified_at::date, s.last_reviewed_at::date, current_date)::text,
    'strictVerified', true,
    'sources', coalesce((select jsonb_agg(distinct os.url order by os.url) from public.opportunity_sources os where os.cycle_id=c.id and os.status='active' and os.tier<=2), jsonb_build_array(c.official_url)),
    'type', case
      when lower(c.title) like '%scholar%' then 'scholarship'
      when lower(c.title) like '%fellow%' then 'fellowship'
      when lower(c.title) like '%grant%' then 'grant'
      when lower(c.title) like '%intern%' then 'internship'
      when lower(c.title) like '%research%' then 'research'
      when lower(c.title) like '%accelerator%' then 'accelerator'
      else 'other' end,
    'article', jsonb_build_object(
      'dek', coalesce(nullif(concat_ws(' ', c.title, c.eligibility->>'geographic_scope'),''),c.title),
      'whoFor', jsonb_build_array(coalesce(c.eligibility->>'geographic_scope','Eligible applicants as defined by the provider')),
      'whatYouGet', coalesce(c.funding->>'coverage',c.funding->>'amount','See official source'),
      'howToApply', jsonb_build_array('Review the official eligibility and application instructions.', 'Apply through the official application route.')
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
