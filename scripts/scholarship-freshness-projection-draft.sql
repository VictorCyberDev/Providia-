\set ON_ERROR_STOP on
-- Review draft only, separate from migrations. This file ends in ROLLBACK.
BEGIN;
CREATE FUNCTION public.managed_scholarship_freshness_v1(p_slug text)
RETURNS TABLE(managed boolean, freshest_verified_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
WITH listing AS (
 SELECT c.slug,c.status,c.deadline,c.domain_cycle_id,c.record,
   c.record->>'officialUrl' AS canonical_url,c.record->>'applicationUrl' AS canonical_apply,
   coalesce(c.record->>'intakeBatch','') ~ '^scholarship-v1:' AS managed
 FROM public.collected_opportunities c WHERE c.slug=p_slug
), validated AS (
 SELECT l.slug,max(o.fetched_at) AS freshest_verified_at
 FROM listing l
 JOIN private.scholarship_batch_publication_v1 p
   ON p.slug=l.slug AND p.cycle_id=l.domain_cycle_id
 JOIN private.scholarship_batch_revision_v1 r USING(batch_key,row_no,review_sha256)
 JOIN public.opportunity_cycles c
   ON c.id=p.cycle_id AND c.status='live' AND c.deadline=l.deadline
 JOIN public.opportunity_cycle_editorial_state e
   ON e.cycle_id=c.id AND e.strict_verified AND e.editorial_state='published'
 JOIN public.opportunity_sources s
   ON s.cycle_id=c.id AND s.url=l.canonical_url AND s.normalized_url=l.canonical_url
     AND s.is_official AND s.tier=1 AND s.status='active'
 JOIN public.source_health h ON h.source_id=s.id
   AND h.health_state IN ('healthy','restored') AND h.consecutive_failures=0
   AND h.last_http_status=200 AND h.redirect_scope='none' AND h.stale_since IS NULL
   AND h.final_url=l.canonical_url
 JOIN public.opportunity_source_snapshots o
   ON o.id=h.last_known_good_snapshot_id AND o.source_id=s.id
   AND o.available AND o.http_status=200 AND o.extractor_version='recheck-2/facts-1'
   AND o.fetched_at=h.last_known_good_at AND o.fetched_at=h.last_success_at
 WHERE l.managed AND l.status='live'
   AND l.deadline>(transaction_timestamp() AT TIME ZONE 'UTC')::date
   AND c.opens_on <= (transaction_timestamp() AT TIME ZONE 'UTC')::date
   AND c.official_url=l.canonical_url AND c.application_url=l.canonical_apply
   AND l.record=jsonb_set(r.record,'{status}','"live"')
   AND o.fetched_at>=p.created_at AND o.fetched_at<=transaction_timestamp()
   AND o.structured_payload->'deadlineFound'='true'::jsonb
   AND o.structured_payload->'ambiguous'='[]'::jsonb
   AND NOT EXISTS(SELECT 1 FROM public.source_fact_flags f WHERE f.cycle_id=c.id AND f.flag_state='open')
   AND NOT EXISTS(SELECT 1 FROM public.opportunity_source_snapshots later WHERE later.source_id=s.id AND later.id>o.id)
   AND EXISTS(SELECT 1 FROM public.source_snapshot_facts f WHERE f.snapshot_id=o.id AND f.source_id=s.id AND f.cycle_id=c.id
     AND f.fact_key='status' AND f.evidence_method='phrase' AND f.fact_value='"open"'::jsonb
     AND nullif(btrim(f.snippet),'') IS NOT NULL)
   AND EXISTS(SELECT 1 FROM public.source_snapshot_facts f WHERE f.snapshot_id=o.id AND f.source_id=s.id AND f.cycle_id=c.id
     AND f.fact_key='deadline' AND f.evidence_method='keyword_date' AND f.fact_value=to_jsonb(l.deadline::text)
     AND nullif(btrim(f.snippet),'') IS NOT NULL)
   AND EXISTS(SELECT 1 FROM public.source_snapshot_facts f WHERE f.snapshot_id=o.id AND f.source_id=s.id AND f.cycle_id=c.id
     AND f.fact_key='application_url' AND f.evidence_method='link' AND f.fact_value=to_jsonb(l.canonical_apply)
     AND nullif(btrim(f.snippet),'') IS NOT NULL)
 GROUP BY l.slug
)
SELECT l.managed,v.freshest_verified_at FROM listing l LEFT JOIN validated v USING(slug);
$$;
REVOKE ALL ON FUNCTION public.managed_scholarship_freshness_v1(text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.managed_scholarship_freshness_v1(text) TO service_role;

-- Never installs or grants in production when accidentally executed.
ROLLBACK;
