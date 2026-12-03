
CREATE FUNCTION pg_temp.observe_freshness_case(
 p_cycle text,p_url text,p_deadline date,p_apply text,p_status text,p_ambiguous jsonb DEFAULT '[]'::jsonb,
 p_http integer DEFAULT 200,p_health text DEFAULT 'healthy'
) RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog AS $$
 SELECT public.source_record_recheck(
   p_cycle,p_url,p_url,encode(sha256(convert_to(jsonb_build_array(p_url,p_deadline,p_apply,p_status,p_http,p_ambiguous)::text,'UTF8')),'hex'),
   p_http,p_http=200,p_url,'none',p_health,
   CASE WHEN p_http<>200 THEN '[]'::jsonb ELSE jsonb_build_array(
     jsonb_build_object('key','deadline','value',p_deadline::text,'fingerprint',repeat('a',64),'method','keyword_date','snippet','Fixture date closely attributed to the deadline'),
     jsonb_build_object('key','status','value',p_status,'fingerprint',repeat('b',64),'method','phrase','snippet','Fixture exact expression of cycle status'),
     jsonb_build_object('key','application_url','value',p_apply,'fingerprint',repeat('c',64),'method','link','snippet','Fixture authorised application link')
   ) END,'[]'::jsonb,
   jsonb_build_object('deadlineFound',p_http=200,'ambiguous',p_ambiguous,'finalUrl',p_url),
   'recheck-2/facts-1'
 );
$$;

DO $$
DECLARE
 slug_key constant text := 'parity-sealed-award-1';
 fixture_cycle_id constant text := 'cycle:parity-sealed-award-1';
 canonical constant text := 'https://official.example.invalid/award/1';
 apply_url constant text := 'https://forms.example.invalid/apply/1';
 dt constant date := CURRENT_DATE+25;
 before_record jsonb;
 observed timestamptz;
BEGIN
  SELECT record INTO before_record FROM public.collected_opportunities WHERE slug=slug_key;
  IF NOT EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1('parity-existing-unmanaged') WHERE NOT managed) OR
     EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1('missing-fixture-award')) OR
     EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1(slug_key) WHERE freshest_verified_at IS NOT NULL) THEN
      RAISE EXCEPTION 'legacy or initial seed freshness changed';
  END IF;
  RAISE NOTICE 'PASS legacy path unchanged and intake observations are not treated as rechecks';

  PERFORM pg_temp.observe_freshness_case(fixture_cycle_id,'https://another.example.invalid/award/1',dt,apply_url,'open');
  IF EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1(slug_key) WHERE freshest_verified_at IS NOT NULL)
    THEN RAISE EXCEPTION 'an alternate source changed managed freshness'; END IF;
  RAISE NOTICE 'PASS cross-source observation denied even with matching fact values';

  PERFORM pg_temp.observe_freshness_case(fixture_cycle_id,canonical,dt+1,apply_url,'open');
  IF EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1(slug_key) WHERE freshest_verified_at IS NOT NULL)
    THEN RAISE EXCEPTION 'a changed deadline changed managed freshness'; END IF;
  PERFORM pg_temp.observe_freshness_case(fixture_cycle_id,canonical,dt,'https://forms.example.invalid/wrong','open');
  IF EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1(slug_key) WHERE freshest_verified_at IS NOT NULL)
    THEN RAISE EXCEPTION 'a changed official application link changed managed freshness'; END IF;
  PERFORM pg_temp.observe_freshness_case(fixture_cycle_id,canonical,dt,apply_url,'closed');
  IF EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1(slug_key) WHERE freshest_verified_at IS NOT NULL)
    THEN RAISE EXCEPTION 'a closed observation changed managed freshness'; END IF;
  RAISE NOTICE 'PASS exact deadline, official applicant link and current open state required';

  PERFORM pg_temp.observe_freshness_case(fixture_cycle_id,canonical,dt,apply_url,'open','["deadline"]'::jsonb);
  IF EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1(slug_key) WHERE freshest_verified_at IS NOT NULL)
    THEN RAISE EXCEPTION 'ambiguous multi-call evidence changed managed freshness'; END IF;
  RAISE NOTICE 'PASS ambiguous multi-call observation held instead of guessing a deadline';

  PERFORM pg_temp.observe_freshness_case(fixture_cycle_id,canonical,dt,apply_url,'open');
  SELECT freshest_verified_at INTO observed FROM public.managed_scholarship_freshness_v1(slug_key);
  IF observed IS DISTINCT FROM transaction_timestamp() OR
     before_record IS DISTINCT FROM (SELECT record FROM public.collected_opportunities WHERE slug=slug_key) OR
     NOT EXISTS(SELECT 1 FROM public.opportunity_cycle_editorial_state WHERE cycle_id=fixture_cycle_id AND strict_verified AND editorial_state='published') THEN
     RAISE NOTICE 'fixture diagnostics: stamp %, sealed %, cycle %, observations %', observed,
       before_record IS NOT DISTINCT FROM (SELECT record FROM public.collected_opportunities WHERE slug=slug_key),
       (SELECT jsonb_build_object('cycle',to_jsonb(c),'editorial',to_jsonb(e),'promotion',to_jsonb(p))
          FROM public.opportunity_cycles c JOIN public.opportunity_cycle_editorial_state e ON e.cycle_id=c.id
          JOIN private.scholarship_batch_publication_v1 p ON p.cycle_id=c.id WHERE c.id=fixture_cycle_id),
       (SELECT jsonb_agg(jsonb_build_object('source',to_jsonb(s),'health',to_jsonb(h),'snapshot',to_jsonb(o),'facts',
               (SELECT jsonb_agg(to_jsonb(f)) FROM public.source_snapshot_facts f WHERE f.snapshot_id=o.id)))
        FROM public.opportunity_sources s LEFT JOIN public.source_health h ON h.source_id=s.id
        LEFT JOIN public.opportunity_source_snapshots o ON o.id=h.last_known_good_snapshot_id WHERE s.cycle_id=fixture_cycle_id);
     RAISE EXCEPTION 'valid recheck did not update separate projection or changed sealed facts';
  END IF;
  RAISE NOTICE 'PASS exact current authorised provider recheck projects freshness without writing any sealed applicant fact';

  PERFORM pg_temp.observe_freshness_case(fixture_cycle_id,canonical,dt,apply_url,'open','[]',503,'degraded');
  IF EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1(slug_key) WHERE freshest_verified_at IS NOT NULL)
    THEN RAISE EXCEPTION 'degraded latest observation falsely showed fresh'; END IF;
  PERFORM pg_temp.observe_freshness_case(fixture_cycle_id,canonical,dt,apply_url,'open');
  IF NOT EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1(slug_key) WHERE freshest_verified_at IS NOT NULL)
    THEN RAISE EXCEPTION 'restored current verification not accepted'; END IF;
  RAISE NOTICE 'PASS unavailable latest official observation removes projected freshness and valid recovery restores it';

  -- An expired record with previous observed data must not look fresh.
  UPDATE public.collected_opportunities SET status='expired',deadline=CURRENT_DATE-1
    WHERE slug=slug_key;
  IF NOT EXISTS(SELECT 1 FROM public.managed_scholarship_freshness_v1(slug_key) WHERE managed AND freshest_verified_at IS NULL)
    THEN RAISE EXCEPTION 'expired managed scholarship was projected fresh'; END IF;
  RAISE NOTICE 'PASS expiry suppresses projected freshness even with earlier exact current observation';

  IF has_function_privilege('anon','public.managed_scholarship_freshness_v1(text)','EXECUTE') OR
     has_function_privilege('authenticated','public.managed_scholarship_freshness_v1(text)','EXECUTE') OR
     NOT has_function_privilege('service_role','public.managed_scholarship_freshness_v1(text)','EXECUTE') THEN
     RAISE EXCEPTION 'freshness function leaked to public clients or blocked authorised server';
  END IF;
  RAISE NOTICE 'PASS projection server-only, no private facts or browser role access';
END; $$;
