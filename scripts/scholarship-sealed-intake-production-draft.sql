-- REVIEW DRAFT, not installed by the migration system:
-- Run only in an authorized full-schema nonproduction project after independent review.
-- This file intentionally ROLLBACKs so an accidental execution cannot install it.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='90s';

CREATE TABLE private.scholarship_batch_revision_v1 (
  batch_key text NOT NULL CHECK (batch_key ~ '^scholarship-v1:[a-z0-9]+(-[a-z0-9]+)*$'),
  row_no int NOT NULL CHECK (row_no BETWEEN 1 AND 10000),
  record jsonb NOT NULL CHECK (jsonb_typeof(record)='object'),
  review_context jsonb NOT NULL CHECK (jsonb_typeof(review_context)='object'),
  review_sha256 text NOT NULL CHECK (review_sha256 ~ '^[0-9a-f]{64}
  approved_at timestamptz NOT NULL,
  PRIMARY KEY(batch_key,row_no),
  UNIQUE(batch_key,row_no,review_sha256)
);
CREATE TABLE private.scholarship_batch_publication_v1 (
  batch_key text NOT NULL,
  row_no int NOT NULL,
  review_sha256 text NOT NULL,
  slug text NOT NULL UNIQUE,
  cycle_id text NOT NULL UNIQUE REFERENCES public.opportunity_cycles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(batch_key,row_no),
  FOREIGN KEY(batch_key,row_no,review_sha256) REFERENCES private.scholarship_batch_revision_v1(batch_key,row_no,review_sha256)
);
REVOKE ALL ON private.scholarship_batch_revision_v1,private.scholarship_batch_publication_v1
FROM public,anon,authenticated,service_role;

CREATE FUNCTION private.scholarship_batch_no_rewrite_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'scholarship batch revisions and publication outcomes are immutable';
END; $$;
CREATE TRIGGER scholarship_revision_immutable_v1
BEFORE UPDATE OR DELETE ON private.scholarship_batch_revision_v1 FOR EACH ROW
EXECUTE FUNCTION private.scholarship_batch_no_rewrite_v1();
CREATE TRIGGER scholarship_publication_immutable_v1
BEFORE UPDATE OR DELETE ON private.scholarship_batch_publication_v1 FOR EACH ROW
EXECUTE FUNCTION private.scholarship_batch_no_rewrite_v1();

CREATE FUNCTION private.scholarship_source_key_v1(p_url text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
  SELECT regexp_replace(regexp_replace(regexp_replace(lower(btrim(p_url)), '^https://(www\.)?', ''), '[?#].*$', ''), '/+$', '');
$$;

CREATE FUNCTION private.scholarship_publication_guard_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_old_batch text;
BEGIN
  IF TG_OP='UPDATE' THEN
    v_old_batch := OLD.record->>'intakeBatch';
    IF v_old_batch ~ '^scholarship-v1:' AND NEW.record->>'intakeBatch' IS DISTINCT FROM v_old_batch THEN
      RAISE EXCEPTION 'cannot move a managed scholarship to another intake';
    END IF;
  END IF;
  IF NEW.status <> 'live' OR coalesce(NEW.record->>'intakeBatch','') !~ '^scholarship-v1:' THEN
    RETURN NEW;
  END IF;
  IF NEW.domain_sync_error IS NOT NULL
     OR NEW.deadline < CURRENT_DATE
     OR NEW.slug IS DISTINCT FROM NEW.record->>'slug'
     OR NEW.official_key IS DISTINCT FROM private.scholarship_source_key_v1(NEW.record->>'officialUrl')
     OR NEW.deadline IS DISTINCT FROM (NEW.record->>'deadline')::date
     OR NEW.record->>'status' IS DISTINCT FROM 'live'
     OR NOT EXISTS (
       SELECT 1 FROM private.scholarship_batch_publication_v1 p
       JOIN private.scholarship_batch_revision_v1 r USING(batch_key,row_no,review_sha256)
       JOIN public.opportunity_cycles c ON c.id=p.cycle_id
       JOIN public.opportunity_cycle_editorial_state e ON e.cycle_id=c.id
       WHERE p.batch_key=NEW.record->>'intakeBatch' AND p.row_no::text=NEW.record->>'intakeRow'
         AND p.slug=NEW.slug AND p.cycle_id=NEW.domain_cycle_id
         AND jsonb_set(r.record,'{status}','"live"')=NEW.record
         AND c.legacy_slug=NEW.slug AND c.deadline=NEW.deadline AND c.status='live'
         AND c.verification_state='verified' AND e.strict_verified AND e.editorial_state='published'
     ) THEN
    RAISE EXCEPTION 'managed scholarship needs matching approved content and a strictly published canonical cycle';
  END IF;
  RETURN NEW;
END; $$;
-- BEFORE triggers with the same event execute alphabetically in PostgreSQL. Run after
-- collected_opportunities_domain_sync; the existing November-only guard remains untouched.
CREATE TRIGGER z_guard_scholarship_batch_v1
BEFORE INSERT OR UPDATE ON public.collected_opportunities FOR EACH ROW
EXECUTE FUNCTION private.scholarship_publication_guard_v1();

CREATE FUNCTION private.publish_sealed_scholarship_v1(p_batch text,p_row int,p_sha text)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  r private.scholarship_batch_revision_v1%ROWTYPE;
  v_record jsonb;
  v_context jsonb;
  v_slug text;
  v_cycle text;
  v_sync_error text;
  v_official text;
  v_apply text;
  v_title_key text;
  v_official_key text;
  v_sources jsonb;
  v_notes jsonb;
  v_observation jsonb;
  v_evidence jsonb;
  v_actor text;
  v_src_url text;
  v_observe_result jsonb;
  v_source_ids jsonb := '{}'::jsonb;
  v_snapshot_ids jsonb := '{}'::jsonb;
  v_key text;
  v_fact_source text;
  v_facts jsonb;
  v_required text[];
  v_date date := (transaction_timestamp() AT TIME ZONE 'UTC')::date;
  v_opens date;
  v_deadline date;
BEGIN
  -- Serialize promotions for this intake API; collector races additionally hit its native
  -- uniqueness and the canonical programme/cycle constraint. No upsert or row replacement.
  PERFORM pg_advisory_xact_lock(hashtextextended('providia:private:scholarship-v1-publish',0));
  SELECT * INTO r FROM private.scholarship_batch_revision_v1
    WHERE batch_key=p_batch AND row_no=p_row AND review_sha256=p_sha FOR UPDATE;
  IF NOT FOUND OR r.approved_at IS NULL OR r.approved_at>transaction_timestamp() OR (r.approved_at AT TIME ZONE 'UTC')::date<>v_date THEN
    RAISE EXCEPTION 'sealed same-day review with exact digest required';
  END IF;
  IF EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE batch_key=p_batch AND row_no=p_row) THEN
    RAISE EXCEPTION 'revision already published';
  END IF;
  v_record := r.record;
  v_context := r.review_context;
  v_slug := v_record->>'slug';
  v_official := v_record->>'officialUrl';
  v_apply := v_record->>'applicationUrl';
  v_official_key := private.scholarship_source_key_v1(v_official);
  v_title_key := btrim(regexp_replace(lower(v_record->>'title'),'[^[:alnum:]]+',' ','g'));
  v_sources := v_record->'sources';
  v_notes := v_context->'fieldSource';
  v_evidence := v_context->'observations';
  v_actor := v_context->>'reviewer';
  v_opens := nullif(v_record->>'opens','')::date;
  v_deadline := nullif(v_record->>'deadline','')::date;
  IF v_record->>'intakeBatch' IS DISTINCT FROM p_batch OR v_record->>'intakeRow' IS DISTINCT FROM p_row::text
    OR v_record->>'status' IS DISTINCT FROM 'expired'
    OR coalesce(v_slug,'') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR nullif(v_title_key,'') IS NULL OR coalesce(v_official,'') !~ '^https://[a-z0-9.-]+/'
    OR coalesce(v_apply,'') !~ '^https://[a-z0-9.-]+/'
    OR coalesce(v_record->>'type','') NOT IN ('scholarship','fellowship','grant','research','graduate_program')
    OR nullif(v_record->>'provider','') IS NULL OR nullif(v_record->>'summary','') IS NULL
    OR nullif(v_record->>'amountText','') IS NULL OR nullif(v_record->>'feeNote','') IS NULL
    OR nullif(v_record->>'eligibilityNote','') IS NULL
    OR jsonb_typeof(v_record->'levels') IS DISTINCT FROM 'array' OR jsonb_array_length(v_record->'levels')=0
    OR jsonb_typeof(v_record->'requirements') IS DISTINCT FROM 'array'
    OR (v_record->'eligibleCountries' IS DISTINCT FROM '"any"'::jsonb AND
      (jsonb_typeof(v_record->'eligibleCountries') IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_record->'eligibleCountries')=0))
    OR coalesce(v_record->>'funding','') NOT IN ('full','partial','stipend','travel')
    OR v_record->'domain'->>'cycleId' IS DISTINCT FROM 'cycle:'||v_slug
    OR nullif(v_record->'domain'->>'programmeId','') IS NULL OR nullif(v_record->'domain'->>'cycleKey','') IS NULL
    OR v_record->>'lastVerified' IS DISTINCT FROM v_date::text THEN
    RAISE EXCEPTION 'record lacks required typed award identity, eligibility, fees, funding or review metadata';
  END IF;
  IF v_opens IS NULL OR v_deadline IS NULL OR v_opens>v_date OR v_deadline<=v_date
    OR v_context->>'portalStatus' IS DISTINCT FROM 'open' OR v_context->>'portalCheckedOn' IS DISTINCT FROM v_date::text
    OR nullif(v_actor,'') IS NULL OR coalesce(v_context->>'catalogueInventorySha256','') !~ '^[0-9a-f]{64}$'
    OR coalesce(v_context->>'editorialCommit','') !~ '^[0-9a-f]{40}$'
    OR v_context->>'catalogueCheckedOn' IS DISTINCT FROM v_date::text THEN
    RAISE EXCEPTION 'current application, review, and catalog reconciliation evidence required';
  END IF;
  IF jsonb_typeof(v_sources) IS DISTINCT FROM 'array' OR jsonb_array_length(v_sources) NOT BETWEEN 2 AND 4
    OR v_sources->>0 IS DISTINCT FROM v_official
    OR jsonb_typeof(v_evidence) IS DISTINCT FROM 'array'
    OR jsonb_array_length(v_evidence)<>jsonb_array_length(v_sources)
    OR (SELECT count(DISTINCT private.scholarship_source_key_v1(src)) FROM jsonb_array_elements_text(v_sources) AS ss(src))<>jsonb_array_length(v_sources) THEN
    RAISE EXCEPTION 'two to four independent official sources and matching current snapshots are required';
  END IF;
  IF EXISTS(
    SELECT 1 FROM public.collected_opportunities WHERE slug=v_slug OR official_key=v_official_key OR title_key=v_title_key
  ) OR EXISTS(
    SELECT 1 FROM public.opportunity_cycles WHERE legacy_slug=v_slug OR
      (programme_id=v_record->'domain'->>'programmeId' AND cycle_key=v_record->'domain'->>'cycleKey')
  ) THEN RAISE EXCEPTION 'existing scholarship identity, source, title, or canonical award cycle'; END IF;

  INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
    VALUES(v_slug,'expired',v_record,v_official_key,v_title_key,v_deadline);
  SELECT domain_cycle_id,domain_sync_error INTO v_cycle,v_sync_error FROM public.collected_opportunities WHERE slug=v_slug;
  IF v_cycle IS DISTINCT FROM 'cycle:'||v_slug OR v_sync_error IS NOT NULL THEN
    RAISE EXCEPTION 'canonical synchronization did not resolve the sealed cycle';
  END IF;
  PERFORM private.m3_transition_cycle(v_cycle,'source_captured','editorial',v_actor,'Captured official programme evidence');
  PERFORM private.m3_transition_cycle(v_cycle,'structured','editorial',v_actor,'Structured reviewed programme facts');
  PERFORM private.m3_transition_cycle(v_cycle,'editorial_review','editorial',v_actor,'Approved sealed award revision');

  FOR v_observation IN SELECT value FROM jsonb_array_elements(v_evidence) LOOP
    v_src_url := v_observation->>'url';
    IF coalesce(v_src_url,'') !~ '^https://[a-z0-9.-]+/'
      OR NOT (v_sources ? v_src_url) OR v_source_ids ? v_src_url
      OR coalesce(v_observation->>'sha256','') !~ '^[0-9a-f]{64}$'
      OR v_observation->>'observedOn' IS DISTINCT FROM v_date::text
      OR v_observation->>'httpStatus' IS DISTINCT FROM '200'
      OR jsonb_typeof(v_observation->'facts') IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'source observation does not match approved primary evidence';
    END IF;
    SELECT public.m3_observe_source(v_cycle,v_src_url,v_src_url,v_observation->>'sha256',200,true,
      v_observation->'facts','scholarship-sealed-intake-v1') INTO v_observe_result;
    IF nullif(v_observe_result->>'sourceId','') IS NULL OR nullif(v_observe_result->>'snapshotId','') IS NULL THEN
      RAISE EXCEPTION 'source did not produce canonical observation';
    END IF;
    v_source_ids := v_source_ids || jsonb_build_object(v_src_url,v_observe_result->'sourceId');
    v_snapshot_ids := v_snapshot_ids || jsonb_build_object(v_src_url,v_observe_result->'snapshotId');
  END LOOP;

  v_facts := jsonb_build_object('status','open','opens_on',v_opens::text,'deadline',v_deadline::text,
    'funding',jsonb_build_object('type',v_record->'funding','amountText',v_record->'amountText'),
    'eligibility',jsonb_build_object('countries',v_record->'eligibleCountries','note',v_record->'eligibilityNote','minCgpa',v_record->'minCgpa'),
    'requirements',v_record->'requirements','official_url',v_official,'application_url',v_apply);
  v_required := private.m3_minimum_required_facts(v_cycle);
  IF v_required IS NULL OR NOT (SELECT bool_and(v_facts ? x) FROM unnest(v_required) AS k(x)) THEN
    RAISE EXCEPTION 'unmapped canonical required fact';
  END IF;
  SELECT array_agg(key ORDER BY key) INTO v_required FROM jsonb_object_keys(v_facts) AS f(key);
  FOREACH v_key IN ARRAY v_required LOOP
    v_fact_source := v_notes->>v_key;
    IF v_fact_source IS NULL OR NOT (v_source_ids ? v_fact_source) OR NOT EXISTS(
      SELECT 1 FROM jsonb_array_elements(v_evidence) AS e(value)
       WHERE value->>'url'=v_fact_source AND value->'facts'->v_key = v_facts->v_key
    ) THEN RAISE EXCEPTION 'required fact has no exact supporting primary observation: %',v_key; END IF;
    PERFORM private.m3_record_fact_evidence(v_cycle,v_key,v_facts->v_key,(v_source_ids->>v_fact_source)::bigint,
      (v_snapshot_ids->>v_fact_source)::bigint,'supported','verified',v_actor,'Matched sealed official source evidence',null);
  END LOOP;
  PERFORM private.m3_verify_cycle(v_cycle,v_required,v_actor,'Verified full canonical fact set');
  PERFORM private.m3_transition_cycle(v_cycle,'published','editorial',v_actor,'Approved source-backed scholarship revision');
  INSERT INTO private.scholarship_batch_publication_v1(batch_key,row_no,review_sha256,slug,cycle_id)
    VALUES(p_batch,p_row,p_sha,v_slug,v_cycle);
  UPDATE public.collected_opportunities SET status='live',record=jsonb_set(record,'{status}','"live"'),updated_at=now()
    WHERE slug=v_slug;
  IF NOT EXISTS(
    SELECT 1 FROM public.collected_opportunities c JOIN public.opportunity_cycle_editorial_state e ON e.cycle_id=c.domain_cycle_id
    WHERE c.slug=v_slug AND c.status='live' AND c.domain_sync_error IS NULL AND e.strict_verified AND e.editorial_state='published'
  ) THEN RAISE EXCEPTION 'post-publication invariants did not hold'; END IF;
  RETURN v_cycle;
END; $$;

REVOKE ALL ON FUNCTION private.scholarship_batch_no_rewrite_v1() FROM public,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.scholarship_source_key_v1(text) FROM public,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.scholarship_publication_guard_v1() FROM public,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.publish_sealed_scholarship_v1(text,int,text) FROM public,anon,authenticated,service_role;

-- Deliberate rollback: this review artifact never installs the code or invokes promotion.
ROLLBACK;
),
  CONSTRAINT review_hash_matches_payload CHECK (
    review_sha256=encode(sha256(convert_to(jsonb_build_array(record,review_context)::text,'UTF8')),'hex')),
  approved_at timestamptz NOT NULL,
  PRIMARY KEY(batch_key,row_no),
  UNIQUE(batch_key,row_no,review_sha256)
);
CREATE TABLE private.scholarship_batch_publication_v1 (
  batch_key text NOT NULL,
  row_no int NOT NULL,
  review_sha256 text NOT NULL,
  slug text NOT NULL UNIQUE,
  cycle_id text NOT NULL UNIQUE REFERENCES public.opportunity_cycles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(batch_key,row_no),
  FOREIGN KEY(batch_key,row_no,review_sha256) REFERENCES private.scholarship_batch_revision_v1(batch_key,row_no,review_sha256)
);
REVOKE ALL ON private.scholarship_batch_revision_v1,private.scholarship_batch_publication_v1
FROM public,anon,authenticated,service_role;

CREATE FUNCTION private.scholarship_batch_no_rewrite_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'scholarship batch revisions and publication outcomes are immutable';
END; $$;
CREATE TRIGGER scholarship_revision_immutable_v1
BEFORE UPDATE OR DELETE ON private.scholarship_batch_revision_v1 FOR EACH ROW
EXECUTE FUNCTION private.scholarship_batch_no_rewrite_v1();
CREATE TRIGGER scholarship_publication_immutable_v1
BEFORE UPDATE OR DELETE ON private.scholarship_batch_publication_v1 FOR EACH ROW
EXECUTE FUNCTION private.scholarship_batch_no_rewrite_v1();

CREATE FUNCTION private.scholarship_source_key_v1(p_url text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
  SELECT regexp_replace(regexp_replace(regexp_replace(lower(btrim(p_url)), '^https://(www\.)?', ''), '[?#].*$', ''), '/+$', '');
$$;

CREATE FUNCTION private.scholarship_publication_guard_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_old_batch text;
BEGIN
  IF TG_OP='UPDATE' THEN
    v_old_batch := OLD.record->>'intakeBatch';
    IF v_old_batch ~ '^scholarship-v1:' AND NEW.record->>'intakeBatch' IS DISTINCT FROM v_old_batch THEN
      RAISE EXCEPTION 'cannot move a managed scholarship to another intake';
    END IF;
  END IF;
  IF NEW.status <> 'live' OR coalesce(NEW.record->>'intakeBatch','') !~ '^scholarship-v1:' THEN
    RETURN NEW;
  END IF;
  IF NEW.domain_sync_error IS NOT NULL
     OR NEW.deadline < CURRENT_DATE
     OR NEW.slug IS DISTINCT FROM NEW.record->>'slug'
     OR NEW.official_key IS DISTINCT FROM private.scholarship_source_key_v1(NEW.record->>'officialUrl')
     OR NEW.deadline IS DISTINCT FROM (NEW.record->>'deadline')::date
     OR NEW.record->>'status' IS DISTINCT FROM 'live'
     OR NOT EXISTS (
       SELECT 1 FROM private.scholarship_batch_publication_v1 p
       JOIN private.scholarship_batch_revision_v1 r USING(batch_key,row_no,review_sha256)
       JOIN public.opportunity_cycles c ON c.id=p.cycle_id
       JOIN public.opportunity_cycle_editorial_state e ON e.cycle_id=c.id
       WHERE p.batch_key=NEW.record->>'intakeBatch' AND p.row_no::text=NEW.record->>'intakeRow'
         AND p.slug=NEW.slug AND p.cycle_id=NEW.domain_cycle_id
         AND jsonb_set(r.record,'{status}','"live"')=NEW.record
         AND c.legacy_slug=NEW.slug AND c.deadline=NEW.deadline AND c.status='live'
         AND c.verification_state='verified' AND e.strict_verified AND e.editorial_state='published'
     ) THEN
    RAISE EXCEPTION 'managed scholarship needs matching approved content and a strictly published canonical cycle';
  END IF;
  RETURN NEW;
END; $$;
-- BEFORE triggers with the same event execute alphabetically in PostgreSQL. Run after
-- collected_opportunities_domain_sync; the existing November-only guard remains untouched.
CREATE TRIGGER z_guard_scholarship_batch_v1
BEFORE INSERT OR UPDATE ON public.collected_opportunities FOR EACH ROW
EXECUTE FUNCTION private.scholarship_publication_guard_v1();

CREATE FUNCTION private.publish_sealed_scholarship_v1(p_batch text,p_row int,p_sha text)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  r private.scholarship_batch_revision_v1%ROWTYPE;
  v_record jsonb;
  v_context jsonb;
  v_slug text;
  v_cycle text;
  v_sync_error text;
  v_official text;
  v_apply text;
  v_title_key text;
  v_official_key text;
  v_sources jsonb;
  v_notes jsonb;
  v_observation jsonb;
  v_evidence jsonb;
  v_actor text;
  v_src_url text;
  v_observe_result jsonb;
  v_source_ids jsonb := '{}'::jsonb;
  v_snapshot_ids jsonb := '{}'::jsonb;
  v_key text;
  v_fact_source text;
  v_facts jsonb;
  v_required text[];
  v_date date := (transaction_timestamp() AT TIME ZONE 'UTC')::date;
  v_opens date;
  v_deadline date;
BEGIN
  -- Serialize promotions for this intake API; collector races additionally hit its native
  -- uniqueness and the canonical programme/cycle constraint. No upsert or row replacement.
  PERFORM pg_advisory_xact_lock(hashtextextended('providia:private:scholarship-v1-publish',0));
  SELECT * INTO r FROM private.scholarship_batch_revision_v1
    WHERE batch_key=p_batch AND row_no=p_row AND review_sha256=p_sha FOR UPDATE;
  IF NOT FOUND OR r.approved_at IS NULL OR (r.approved_at AT TIME ZONE 'UTC')::date<>v_date THEN
    RAISE EXCEPTION 'sealed same-day review with exact digest required';
  END IF;
  IF EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE batch_key=p_batch AND row_no=p_row) THEN
    RAISE EXCEPTION 'revision already published';
  END IF;
  v_record := r.record;
  v_context := r.review_context;
  v_slug := v_record->>'slug';
  v_official := v_record->>'officialUrl';
  v_apply := v_record->>'applicationUrl';
  v_official_key := private.scholarship_source_key_v1(v_official);
  v_title_key := btrim(regexp_replace(lower(v_record->>'title'),'[^[:alnum:]]+',' ','g'));
  v_sources := v_record->'sources';
  v_notes := v_context->'fieldSource';
  v_evidence := v_context->'observations';
  v_actor := v_context->>'reviewer';
  v_opens := nullif(v_record->>'opens','')::date;
  v_deadline := nullif(v_record->>'deadline','')::date;
  IF v_record->>'intakeBatch' IS DISTINCT FROM p_batch OR v_record->>'intakeRow' IS DISTINCT FROM p_row::text
    OR v_record->>'status' IS DISTINCT FROM 'expired'
    OR coalesce(v_slug,'') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR nullif(v_title_key,'') IS NULL OR coalesce(v_official,'') !~ '^https://[a-z0-9.-]+/'
    OR coalesce(v_apply,'') !~ '^https://[a-z0-9.-]+/'
    OR coalesce(v_record->>'type','') NOT IN ('scholarship','fellowship','grant','research','graduate_program')
    OR nullif(v_record->>'provider','') IS NULL OR nullif(v_record->>'summary','') IS NULL
    OR nullif(v_record->>'amountText','') IS NULL OR nullif(v_record->>'feeNote','') IS NULL
    OR nullif(v_record->>'eligibilityNote','') IS NULL
    OR jsonb_typeof(v_record->'levels') IS DISTINCT FROM 'array' OR jsonb_array_length(v_record->'levels')=0
    OR jsonb_typeof(v_record->'requirements') IS DISTINCT FROM 'array'
    OR (v_record->'eligibleCountries' IS DISTINCT FROM '"any"'::jsonb AND
      (jsonb_typeof(v_record->'eligibleCountries') IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_record->'eligibleCountries')=0))
    OR coalesce(v_record->>'funding','') NOT IN ('full','partial','stipend','travel')
    OR v_record->'domain'->>'cycleId' IS DISTINCT FROM 'cycle:'||v_slug
    OR nullif(v_record->'domain'->>'programmeId','') IS NULL OR nullif(v_record->'domain'->>'cycleKey','') IS NULL
    OR v_record->>'lastVerified' IS DISTINCT FROM v_date::text THEN
    RAISE EXCEPTION 'record lacks required typed award identity, eligibility, fees, funding or review metadata';
  END IF;
  IF v_opens IS NULL OR v_deadline IS NULL OR v_opens>v_date OR v_deadline<=v_date
    OR v_context->>'portalStatus' IS DISTINCT FROM 'open' OR v_context->>'portalCheckedOn' IS DISTINCT FROM v_date::text
    OR nullif(v_actor,'') IS NULL OR coalesce(v_context->>'catalogueInventorySha256','') !~ '^[0-9a-f]{64}$'
    OR coalesce(v_context->>'editorialCommit','') !~ '^[0-9a-f]{40}$'
    OR v_context->>'catalogueCheckedOn' IS DISTINCT FROM v_date::text THEN
    RAISE EXCEPTION 'current application, review, and catalog reconciliation evidence required';
  END IF;
  IF jsonb_typeof(v_sources) IS DISTINCT FROM 'array' OR jsonb_array_length(v_sources) NOT BETWEEN 2 AND 4
    OR v_sources->>0 IS DISTINCT FROM v_official
    OR jsonb_typeof(v_evidence) IS DISTINCT FROM 'array'
    OR jsonb_array_length(v_evidence)<>jsonb_array_length(v_sources)
    OR (SELECT count(DISTINCT private.scholarship_source_key_v1(src)) FROM jsonb_array_elements_text(v_sources) AS ss(src))<>jsonb_array_length(v_sources) THEN
    RAISE EXCEPTION 'two to four independent official sources and matching current snapshots are required';
  END IF;
  IF EXISTS(
    SELECT 1 FROM public.collected_opportunities WHERE slug=v_slug OR official_key=v_official_key OR title_key=v_title_key
  ) OR EXISTS(
    SELECT 1 FROM public.opportunity_cycles WHERE legacy_slug=v_slug OR
      (programme_id=v_record->'domain'->>'programmeId' AND cycle_key=v_record->'domain'->>'cycleKey')
  ) THEN RAISE EXCEPTION 'existing scholarship identity, source, title, or canonical award cycle'; END IF;

  INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
    VALUES(v_slug,'expired',v_record,v_official_key,v_title_key,v_deadline);
  SELECT domain_cycle_id,domain_sync_error INTO v_cycle,v_sync_error FROM public.collected_opportunities WHERE slug=v_slug;
  IF v_cycle IS DISTINCT FROM 'cycle:'||v_slug OR v_sync_error IS NOT NULL THEN
    RAISE EXCEPTION 'canonical synchronization did not resolve the sealed cycle';
  END IF;
  PERFORM private.m3_transition_cycle(v_cycle,'source_captured','editorial',v_actor,'Captured official programme evidence');
  PERFORM private.m3_transition_cycle(v_cycle,'structured','editorial',v_actor,'Structured reviewed programme facts');
  PERFORM private.m3_transition_cycle(v_cycle,'editorial_review','editorial',v_actor,'Approved sealed award revision');

  FOR v_observation IN SELECT value FROM jsonb_array_elements(v_evidence) LOOP
    v_src_url := v_observation->>'url';
    IF coalesce(v_src_url,'') !~ '^https://[a-z0-9.-]+/'
      OR NOT (v_sources ? v_src_url) OR v_source_ids ? v_src_url
      OR coalesce(v_observation->>'sha256','') !~ '^[0-9a-f]{64}$'
      OR v_observation->>'observedOn' IS DISTINCT FROM v_date::text
      OR v_observation->>'httpStatus' IS DISTINCT FROM '200'
      OR jsonb_typeof(v_observation->'facts') IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'source observation does not match approved primary evidence';
    END IF;
    SELECT public.m3_observe_source(v_cycle,v_src_url,v_src_url,v_observation->>'sha256',200,true,
      v_observation->'facts','scholarship-sealed-intake-v1') INTO v_observe_result;
    IF nullif(v_observe_result->>'sourceId','') IS NULL OR nullif(v_observe_result->>'snapshotId','') IS NULL THEN
      RAISE EXCEPTION 'source did not produce canonical observation';
    END IF;
    v_source_ids := v_source_ids || jsonb_build_object(v_src_url,v_observe_result->'sourceId');
    v_snapshot_ids := v_snapshot_ids || jsonb_build_object(v_src_url,v_observe_result->'snapshotId');
  END LOOP;

  v_facts := jsonb_build_object('status','open','opens_on',v_opens::text,'deadline',v_deadline::text,
    'funding',jsonb_build_object('type',v_record->'funding','amountText',v_record->'amountText'),
    'eligibility',jsonb_build_object('countries',v_record->'eligibleCountries','note',v_record->'eligibilityNote','minCgpa',v_record->'minCgpa'),
    'requirements',v_record->'requirements','official_url',v_official,'application_url',v_apply);
  v_required := private.m3_minimum_required_facts(v_cycle);
  IF v_required IS NULL OR NOT (SELECT bool_and(v_facts ? x) FROM unnest(v_required) AS k(x)) THEN
    RAISE EXCEPTION 'unmapped canonical required fact';
  END IF;
  SELECT array_agg(key ORDER BY key) INTO v_required FROM jsonb_object_keys(v_facts) AS f(key);
  FOREACH v_key IN ARRAY v_required LOOP
    v_fact_source := v_notes->>v_key;
    IF v_fact_source IS NULL OR NOT (v_source_ids ? v_fact_source) OR NOT EXISTS(
      SELECT 1 FROM jsonb_array_elements(v_evidence) AS e(value)
       WHERE value->>'url'=v_fact_source AND value->'facts'->v_key = v_facts->v_key
    ) THEN RAISE EXCEPTION 'required fact has no exact supporting primary observation: %',v_key; END IF;
    PERFORM private.m3_record_fact_evidence(v_cycle,v_key,v_facts->v_key,(v_source_ids->>v_fact_source)::bigint,
      (v_snapshot_ids->>v_fact_source)::bigint,'supported','verified',v_actor,'Matched sealed official source evidence',null);
  END LOOP;
  PERFORM private.m3_verify_cycle(v_cycle,v_required,v_actor,'Verified full canonical fact set');
  PERFORM private.m3_transition_cycle(v_cycle,'published','editorial',v_actor,'Approved source-backed scholarship revision');
  INSERT INTO private.scholarship_batch_publication_v1(batch_key,row_no,review_sha256,slug,cycle_id)
    VALUES(p_batch,p_row,p_sha,v_slug,v_cycle);
  UPDATE public.collected_opportunities SET status='live',record=jsonb_set(record,'{status}','"live"'),updated_at=now()
    WHERE slug=v_slug;
  IF NOT EXISTS(
    SELECT 1 FROM public.collected_opportunities c JOIN public.opportunity_cycle_editorial_state e ON e.cycle_id=c.domain_cycle_id
    WHERE c.slug=v_slug AND c.status='live' AND c.domain_sync_error IS NULL AND e.strict_verified AND e.editorial_state='published'
  ) THEN RAISE EXCEPTION 'post-publication invariants did not hold'; END IF;
  RETURN v_cycle;
END; $$;

REVOKE ALL ON FUNCTION private.scholarship_batch_no_rewrite_v1() FROM public,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.scholarship_source_key_v1(text) FROM public,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.scholarship_publication_guard_v1() FROM public,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.publish_sealed_scholarship_v1(text,int,text) FROM public,anon,authenticated,service_role;

-- Deliberate rollback: this review artifact never installs the code or invokes promotion.
ROLLBACK;
