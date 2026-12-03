\set ON_ERROR_STOP on
-- Production-shaped acceptance only. Uses actual M3 procedures on a disposable mirror.
-- Do not put this test under migrations or run it on a database containing real rows.
DO $$
BEGIN
  IF current_database() <> 'fixture'
    OR pg_catalog.to_regclass('public.collected_opportunities') IS NOT NULL
    OR NOT EXISTS(SELECT 1 FROM public.opportunity_cycles WHERE id='cycle:programme-one-2027')
  THEN
    RAISE EXCEPTION 'refusing to run outside a fresh scholarship CI database with the M2 test mirror';
  END IF;
END
$$;

BEGIN;

CREATE TABLE private.intake_ci_revision (
  batch text NOT NULL CHECK (batch = 'fixture-new-intake-v1'),
  n integer NOT NULL CHECK (n > 0),
  approved jsonb NOT NULL,
  review_context jsonb NOT NULL,
  approval_hash text NOT NULL UNIQUE,
  PRIMARY KEY (batch,n)
);
CREATE TABLE private.intake_ci_promotion (
  batch text NOT NULL,
  n integer NOT NULL,
  cycle_id text NOT NULL UNIQUE REFERENCES public.opportunity_cycles(id),
  approval_hash text NOT NULL REFERENCES private.intake_ci_revision(approval_hash),
  PRIMARY KEY(batch,n),
  FOREIGN KEY(batch,n) REFERENCES private.intake_ci_revision(batch,n)
);
CREATE TABLE public.collected_opportunities (
  slug text PRIMARY KEY,
  status text NOT NULL CHECK(status IN ('expired','live')),
  record jsonb NOT NULL,
  official_key text NOT NULL UNIQUE,
  deadline date NOT NULL,
  domain_cycle_id text NOT NULL REFERENCES public.opportunity_cycles(id),
  domain_sync_error text
);
ALTER TABLE public.collected_opportunities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.intake_ci_revision, private.intake_ci_promotion, public.collected_opportunities FROM public,anon,authenticated,service_role;
CREATE POLICY collected_ci_read_live ON public.collected_opportunities FOR SELECT TO anon USING (status='live' AND deadline >= CURRENT_DATE);
GRANT SELECT ON public.collected_opportunities TO anon;

CREATE FUNCTION private.intake_ci_no_rewrite() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE='P7101',MESSAGE='new-batch review and audit history is immutable';
END; $$;
CREATE TRIGGER no_rewrite_revision BEFORE UPDATE OR DELETE ON private.intake_ci_revision FOR EACH ROW EXECUTE FUNCTION private.intake_ci_no_rewrite();
CREATE TRIGGER no_rewrite_promotion BEFORE UPDATE OR DELETE ON private.intake_ci_promotion FOR EACH ROW EXECUTE FUNCTION private.intake_ci_no_rewrite();

CREATE FUNCTION private.intake_ci_page_key(p_url text) RETURNS text
LANGUAGE SQL IMMUTABLE STRICT SET search_path=pg_catalog AS $$
  SELECT regexp_replace(regexp_replace(regexp_replace(lower(p_url), '^https://(www\.)?', ''), '[?#].*$', ''), '/+$', '');
$$;

CREATE FUNCTION private.intake_ci_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  matches boolean;
BEGIN
  IF NEW.status <> 'live' OR NEW.record->>'intakeBatch' IS DISTINCT FROM 'fixture-new-intake-v1' THEN
    RETURN NEW;
  END IF;
  IF NEW.deadline < CURRENT_DATE OR NEW.slug IS DISTINCT FROM NEW.record->>'slug'
    OR NEW.official_key IS DISTINCT FROM private.intake_ci_page_key(NEW.record->>'officialUrl') THEN
    RAISE EXCEPTION USING ERRCODE='P7102',MESSAGE='publication identity or deadline differs from approved record';
  END IF;
  SELECT EXISTS(
    SELECT 1 FROM private.intake_ci_revision r
    JOIN private.intake_ci_promotion p USING(batch,n,approval_hash)
    JOIN public.opportunity_cycle_editorial_state e ON e.cycle_id=p.cycle_id
    JOIN public.opportunity_cycles c ON c.id=p.cycle_id
    WHERE r.batch=NEW.record->>'intakeBatch'
      AND r.n::text=NEW.record->>'intakeRow' AND r.approved=NEW.record
      AND c.legacy_slug=NEW.slug AND p.cycle_id=NEW.domain_cycle_id AND c.deadline=NEW.deadline
      AND c.verification_state='verified' AND e.editorial_state='published' AND e.strict_verified
      AND NEW.domain_sync_error IS NULL
  ) INTO matches;
  IF NOT matches THEN
    RAISE EXCEPTION USING ERRCODE='P7103',MESSAGE='missing matching immutable approval or M3 strict publication';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER additive_ci_guard BEFORE INSERT OR UPDATE ON public.collected_opportunities FOR EACH ROW EXECUTE FUNCTION private.intake_ci_guard();

CREATE FUNCTION private.intake_ci_promote(p_batch text,p_n int,p_supplied jsonb)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  rev private.intake_ci_revision%ROWTYPE;
  v_slug text := p_supplied->>'slug';
  v_cycle text := 'cycle:'||v_slug;
  primary_url text := p_supplied->>'officialUrl';
  application_url text := p_supplied->>'applicationUrl';
  snapshots jsonb;
  review_actor text;
  v_item jsonb;
  s_url text;
  source_id bigint;
  snapshot_id bigint;
  source_ids jsonb := '{}'::jsonb;
  snapshot_ids jsonb := '{}'::jsonb;
  fact_source text;
  facts jsonb;
  k text;
  fact_keys text[];
BEGIN
  SELECT * INTO rev FROM private.intake_ci_revision WHERE batch=p_batch AND n=p_n FOR UPDATE;
  IF NOT FOUND OR rev.approved IS DISTINCT FROM p_supplied OR
     rev.approval_hash IS DISTINCT FROM pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
       jsonb_build_array(rev.approved,rev.review_context)::text, 'UTF8')), 'hex') OR
     p_supplied->>'intakeBatch' IS DISTINCT FROM p_batch OR p_supplied->>'intakeRow' IS DISTINCT FROM p_n::text THEN
    RAISE EXCEPTION USING ERRCODE='P7104',MESSAGE='exact sealed batch row required';
  END IF;
  IF (p_supplied->>'opens')::date > CURRENT_DATE OR (p_supplied->>'deadline')::date <= CURRENT_DATE
    OR p_supplied->>'portalStatus' IS DISTINCT FROM 'open'
    OR rev.review_context->>'checkedOn' IS DISTINCT FROM CURRENT_DATE::text THEN
    RAISE EXCEPTION USING ERRCODE='P7105',MESSAGE='award or application route not verified open for this review date';
  END IF;
  snapshots := rev.review_context->'observations';
  review_actor := rev.review_context->>'reviewer';
  IF nullif(review_actor,'') IS NULL OR jsonb_typeof(snapshots) IS DISTINCT FROM 'array' OR jsonb_array_length(snapshots)<2 THEN
    RAISE EXCEPTION USING ERRCODE='P7106',MESSAGE='independently reviewed source snapshots are required';
  END IF;
  IF NOT (SELECT count(DISTINCT private.intake_ci_page_key(value->>'url'))>=2
      FROM jsonb_array_elements(snapshots) WHERE value->>'on'=CURRENT_DATE::text AND value->>'url' LIKE 'https://%'
        AND length(value->>'body')>=250)
    OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(snapshots) WHERE value->>'url'=primary_url) THEN
    RAISE EXCEPTION USING ERRCODE='P7106',MESSAGE='two current distinct official source observations are required';
  END IF;

  -- Exact M2/M3 cycle columns. The mirror omits production's collected->cycle sync trigger;
  -- this fixture inserts the same cycle explicitly, initially hidden in the public collected table.
  INSERT INTO public.opportunity_cycles(id,programme_id,cycle_key,legacy_slug,title,status,opens_on,deadline,
    funding,eligibility,requirements,official_url,application_url,source_url,source_origin)
  VALUES(v_cycle,p_supplied->>'programmeId',p_supplied->>'cycleKey',v_slug,p_supplied->>'title',
    'expired',(p_supplied->>'opens')::date,(p_supplied->>'deadline')::date,p_supplied->'funding',
    p_supplied->'eligibility',p_supplied->'requirements',primary_url,application_url,primary_url,'editorial');
  INSERT INTO public.collected_opportunities (slug,status,record,official_key,deadline,domain_cycle_id)
  VALUES(v_slug,'expired',p_supplied,private.intake_ci_page_key(primary_url),(p_supplied->>'deadline')::date,v_cycle);

  PERFORM private.m3_transition_cycle(v_cycle,'source_captured','editorial',review_actor,'Observed two official pages');
  PERFORM private.m3_transition_cycle(v_cycle,'structured','editorial',review_actor,'Structured reviewed award');
  PERFORM private.m3_transition_cycle(v_cycle,'editorial_review','editorial',review_actor,'Facts attributed to exact reviewed source');

  FOR v_item IN SELECT value FROM jsonb_array_elements(snapshots) LOOP
    s_url := v_item->>'url';
    IF s_url NOT LIKE 'https://%' OR v_item->>'on' IS DISTINCT FROM CURRENT_DATE::text OR length(v_item->>'body')<250 THEN
      RAISE EXCEPTION USING ERRCODE='P7106',MESSAGE='unusable official source snapshot';
    END IF;
    INSERT INTO public.opportunity_sources(provider_id,programme_id,cycle_id,url,normalized_url,source_type,tier,is_official)
    SELECT p.provider_id,p.id,v_cycle,s_url,s_url,
      CASE WHEN s_url=application_url THEN 'official_application' ELSE 'official_owner' END,1,true
    FROM public.opportunity_programmes p WHERE p.id=p_supplied->>'programmeId'
    RETURNING id INTO source_id;
    INSERT INTO public.opportunity_source_snapshots (source_id,content_hash,fetched_at,http_status,available,extractor_version,structured_payload)
    VALUES(source_id,encode(sha256(convert_to(v_item->>'body','UTF8')),'hex'),clock_timestamp(),200,true,'intake-ci-exact-m3',v_item->'factValues')
    RETURNING id INTO snapshot_id;
    source_ids := source_ids || jsonb_build_object(s_url,source_id);
    snapshot_ids := snapshot_ids || jsonb_build_object(s_url,snapshot_id);
  END LOOP;

  facts := jsonb_build_object('status','live','opens_on',p_supplied->'opens','deadline',p_supplied->'deadline',
    'funding',p_supplied->'funding','eligibility',p_supplied->'eligibility','requirements',p_supplied->'requirements',
    'official_url',primary_url,'application_url',application_url);
  SELECT array_agg(key) INTO fact_keys FROM jsonb_object_keys(facts) AS keys(key);
  FOREACH k IN ARRAY fact_keys LOOP
    fact_source := rev.review_context->'factSource'->>k;
    IF fact_source IS NULL OR source_ids->>fact_source IS NULL OR NOT EXISTS(
      SELECT 1 FROM jsonb_array_elements(snapshots) WHERE value->>'url'=fact_source
        AND value->'factValues'->k=facts->k
    ) THEN
      RAISE EXCEPTION USING ERRCODE='P7107',MESSAGE='official source does not support approved fact: '||k;
    END IF;
    PERFORM private.m3_record_fact_evidence(v_cycle,k,facts->k,(source_ids->>fact_source)::bigint,
      (snapshot_ids->>fact_source)::bigint,'supported','verified',review_actor,'Matched reviewed official snapshot',null);
  END LOOP;

  PERFORM private.m3_verify_cycle(v_cycle,fact_keys,review_actor,'All required facts individually sourced');
  PERFORM private.m3_transition_cycle(v_cycle,'published','editorial',review_actor,'Strict verification permits publication');
  INSERT INTO private.intake_ci_promotion VALUES(p_batch,p_n,v_cycle,rev.approval_hash);
  UPDATE public.opportunity_cycles SET status='live' WHERE id=v_cycle;
  UPDATE public.collected_opportunities SET status='live' WHERE slug=v_slug;
  RETURN v_cycle;
END; $$;
REVOKE ALL ON FUNCTION private.intake_ci_promote(text,integer,jsonb) FROM public,anon,authenticated,service_role;

-- Fictional records mirror the two evidence patterns, never use real applicants or live URLs:
-- programme 1: terms plus a separate sign-in application. Programme 2: conditional second form
-- requiring completed admissions; test that a generic admissions page cannot attest it.
INSERT INTO public.opportunity_programmes(id,provider_id,slug,name,kind)
VALUES ('programme:provider-one:synthetic-award','provider:provider-one','synthetic-award','Fictional Award','scholarship');

WITH seed AS (
  SELECT n,jsonb_build_object('intakeBatch','fixture-new-intake-v1','intakeRow',n,
    'slug','fixture-shaped-award-'||n,'title','Fixture shaped award '||n,
    'programmeId','programme:provider-one:synthetic-award','cycleKey','version-'||n,
    'opens',CURRENT_DATE-15,'deadline',CURRENT_DATE+25,'portalStatus','open',
    'officialUrl','https://official.example.invalid/award/'||n,
    'applicationUrl','https://forms.example.invalid/apply/'||n,
    'funding',jsonb_build_object('type',CASE WHEN n=1 THEN 'full' ELSE 'partial' END,'amountText','Synthetic award'),
    'eligibility','{"countries":["NG"],"note":"Fictional review"}'::jsonb,'requirements','[]'::jsonb) AS r
  FROM generate_series(1,2) AS rows(n)
), observed AS (
  SELECT n,r,jsonb_build_object(
    'reviewer','fixture-reviewer','checkedOn',CURRENT_DATE,
    'observations',jsonb_build_array(
      jsonb_build_object('url',r->'officialUrl','on',CURRENT_DATE,'body',repeat('Synthetic sponsor terms. ',18),
        'factValues',jsonb_build_object('status','live','opens_on',r->'opens','deadline',r->'deadline',
          'funding',r->'funding','eligibility',r->'eligibility','requirements',r->'requirements','official_url',r->'officialUrl')),
      jsonb_build_object('url',r->'applicationUrl','on',CURRENT_DATE,'body',repeat('Synthetic application route. ',18),
        'factValues',CASE WHEN n=1 THEN jsonb_build_object('application_url',r->'applicationUrl') ELSE '{}'::jsonb END)),
    'factSource',jsonb_build_object('status',r->'officialUrl','opens_on',r->'officialUrl','deadline',r->'officialUrl',
      'funding',r->'officialUrl','eligibility',r->'officialUrl','requirements',r->'officialUrl',
      'official_url',r->'officialUrl','application_url',r->'applicationUrl')
  ) ctx FROM seed
)
INSERT INTO private.intake_ci_revision(batch,n,approved,review_context,approval_hash)
SELECT 'fixture-new-intake-v1',n,r,ctx,encode(sha256(convert_to(jsonb_build_array(r,ctx)::text,'UTF8')),'hex') FROM observed;

DO $$
DECLARE published text;
BEGIN
  BEGIN
    INSERT INTO public.collected_opportunities (slug,status,record,official_key,deadline,domain_cycle_id)
    SELECT approved->>'slug','live',approved,private.intake_ci_page_key(approved->>'officialUrl'),CURRENT_DATE+25,'cycle:programme-one-2027'
    FROM private.intake_ci_revision WHERE n=1;
    RAISE EXCEPTION 'direct live insert did not fail';
  EXCEPTION WHEN SQLSTATE 'P7103' THEN RAISE NOTICE 'PASS additive guard blocked unapproved direct live insertion';
  END;
  published := private.intake_ci_promote('fixture-new-intake-v1',1,(SELECT approved FROM private.intake_ci_revision WHERE n=1));
  IF published IS DISTINCT FROM 'cycle:fixture-shaped-award-1' OR NOT EXISTS (
    SELECT 1 FROM public.opportunity_cycle_editorial_state
    WHERE cycle_id=published AND strict_verified AND editorial_state='published'
  ) THEN RAISE EXCEPTION 'exact M3 strict publication failed'; END IF;
  RAISE NOTICE 'PASS real M3 strictly published the synthetic award';

  BEGIN
    PERFORM private.intake_ci_promote('fixture-new-intake-v1',2,(SELECT approved FROM private.intake_ci_revision WHERE n=2));
    RAISE EXCEPTION 'unsupported fact was published';
  EXCEPTION WHEN SQLSTATE 'P7107' THEN RAISE NOTICE 'PASS incomplete application route evidence rolled back';
  END;
  IF EXISTS (SELECT 1 FROM public.opportunity_cycles WHERE id='cycle:fixture-shaped-award-2')
    OR EXISTS (SELECT 1 FROM public.collected_opportunities WHERE slug='fixture-shaped-award-2')
    OR EXISTS (SELECT 1 FROM private.intake_ci_promotion WHERE n=2)
  THEN RAISE EXCEPTION 'held record produced side effects'; END IF;
END; $$;

DO $$
BEGIN
  IF has_table_privilege('anon','private.intake_ci_revision','SELECT') OR
    has_function_privilege('anon','private.intake_ci_promote(text,integer,jsonb)','EXECUTE') OR
    has_function_privilege('service_role','private.intake_ci_promote(text,integer,jsonb)','EXECUTE')
  THEN RAISE EXCEPTION 'private sealed-batch read/write boundary failed'; END IF;
END; $$;

SET ROLE anon;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.collected_opportunities)<>1 THEN
    RAISE EXCEPTION 'anonymous catalogue must show exactly one strictly published synthetic award';
  END IF;
  RAISE NOTICE 'PASS anonymous catalogue sees one published row, not intake data or write access';
END; $$;
RESET ROLE;

ROLLBACK;

DO $$
BEGIN
  IF to_regclass('public.collected_opportunities') IS NOT NULL OR to_regclass('private.intake_ci_revision') IS NOT NULL OR
    EXISTS (SELECT 1 FROM public.opportunity_cycles WHERE id LIKE 'cycle:fixture-shaped-award%')
  THEN RAISE EXCEPTION 'production-shaped fixture left changes after rollback'; END IF;
  RAISE NOTICE 'PASS rollback left the exact M3 mirror and original seed cycles unchanged';
END; $$;
