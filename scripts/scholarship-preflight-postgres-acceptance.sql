\set ON_ERROR_STOP on
-- Test-only fixture. Run only against a fresh PostgreSQL 17 sandbox.
-- No public/private schemas, migrations, credentials or real rows are referenced.
BEGIN;
CREATE TEMP TABLE staged_award (
  batch_key text NOT NULL CHECK (batch_key LIKE 'fixture-%'),
  row_no int NOT NULL CHECK (row_no > 0),
  record jsonb NOT NULL,
  review_hash text NOT NULL,
  PRIMARY KEY (batch_key, row_no)
) ON COMMIT DROP;

CREATE TEMP TABLE observed_source (
  batch_key text NOT NULL,
  row_no int NOT NULL,
  url text NOT NULL,
  observed_on date NOT NULL,
  body text NOT NULL,
  PRIMARY KEY (batch_key, row_no, url),
  FOREIGN KEY (batch_key, row_no) REFERENCES staged_award
) ON COMMIT DROP;

CREATE TEMP TABLE reviewed_fact (
  batch_key text NOT NULL,
  row_no int NOT NULL,
  name text NOT NULL,
  value jsonb NOT NULL,
  url text NOT NULL,
  PRIMARY KEY (batch_key, row_no, name),
  FOREIGN KEY (batch_key, row_no, url) REFERENCES observed_source
) ON COMMIT DROP;

CREATE TEMP TABLE catalog_award (
  slug text PRIMARY KEY,
  programme_key text NOT NULL,
  cycle_key text NOT NULL,
  canonical_source text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('draft', 'live')),
  strict_verified boolean NOT NULL DEFAULT false,
  UNIQUE (programme_key, cycle_key)
) ON COMMIT DROP;

CREATE TEMP TABLE publish_audit (
  batch_key text NOT NULL,
  row_no int NOT NULL,
  slug text NOT NULL UNIQUE REFERENCES catalog_award,
  review_hash text NOT NULL,
  PRIMARY KEY (batch_key, row_no),
  FOREIGN KEY (batch_key, row_no) REFERENCES staged_award
) ON COMMIT DROP;

-- Models a sealed batch in which approved source facts cannot be rewritten.
CREATE FUNCTION pg_temp.reject_history_change()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE='P7001', MESSAGE='approved history is immutable';
END;
$$;
CREATE TRIGGER immutable_stage BEFORE UPDATE OR DELETE ON staged_award FOR EACH ROW
EXECUTE FUNCTION pg_temp.reject_history_change();
CREATE TRIGGER immutable_source BEFORE UPDATE OR DELETE ON observed_source FOR EACH ROW
EXECUTE FUNCTION pg_temp.reject_history_change();
CREATE TRIGGER immutable_fact BEFORE UPDATE OR DELETE ON reviewed_fact FOR EACH ROW
EXECUTE FUNCTION pg_temp.reject_history_change();

CREATE FUNCTION pg_temp.canonical_page(url text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT regexp_replace(regexp_replace(regexp_replace(lower(btrim(url)), '^https://(www\.)?', ''), '[?#].*$', ''), '/+$', '');
$$;

CREATE FUNCTION pg_temp.record_hash(payload jsonb)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT encode(sha256(convert_to(payload::text, 'UTF8')), 'hex');
$$;

-- Synthetic version of the new-batch gate, not a replacement for M3 functions.
CREATE FUNCTION pg_temp.promote_award(batch text, n int, supplied jsonb, as_of date)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  stage pg_temp.staged_award%ROWTYPE;
  f_name text;
  distinct_pages int;
  slug_value text := supplied->>'slug';
  primary_page text := supplied->>'officialUrl';
  application_page text := supplied->>'applicationUrl';
  canonical text := pg_temp.canonical_page(primary_page);
BEGIN
  SELECT * INTO stage FROM pg_temp.staged_award b WHERE b.batch_key=batch AND b.row_no=n FOR UPDATE;
  IF NOT FOUND OR stage.record IS DISTINCT FROM supplied OR
      stage.review_hash IS DISTINCT FROM pg_temp.record_hash(supplied) THEN
    RAISE EXCEPTION USING ERRCODE='P7002', MESSAGE='payload differs from approved staged revision';
  END IF;
  IF slug_value IS NULL OR slug_value !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR
      nullif(supplied->>'programmeKey','') IS NULL OR nullif(supplied->>'cycleKey','') IS NULL OR
      primary_page IS NULL OR primary_page !~ '^https://[a-z0-9.-]+/' OR
      application_page IS NULL OR application_page !~ '^https://[a-z0-9.-]+/' OR
      supplied->>'portalStatus' IS DISTINCT FROM 'open' OR supplied->>'portalCheckedOn' IS DISTINCT FROM as_of::text OR
      (supplied->>'opens')::date IS NULL OR (supplied->>'deadline')::date IS NULL OR
      (supplied->>'opens')::date > as_of OR (supplied->>'deadline')::date <= as_of THEN
    RAISE EXCEPTION USING ERRCODE='P7003', MESSAGE='confirmed open window and route are required';
  END IF;
  SELECT count(DISTINCT pg_temp.canonical_page(s.url)) INTO distinct_pages
    FROM pg_temp.observed_source s WHERE s.batch_key=batch AND s.row_no=n
    AND s.url ~ '^https://[a-z0-9.-]+/' AND s.observed_on=as_of AND length(s.body)>=250;
  IF distinct_pages < 2 OR NOT EXISTS (
    SELECT 1 FROM pg_temp.observed_source s WHERE s.batch_key=batch AND s.row_no=n
      AND s.url=primary_page AND s.observed_on=as_of AND length(s.body)>=250
  ) THEN
    RAISE EXCEPTION USING ERRCODE='P7004', MESSAGE='two independently observed official pages are required';
  END IF;

  FOREACH f_name IN ARRAY ARRAY['portalStatus','opens','deadline','funding','eligibleCountries','officialUrl','applicationUrl'] LOOP
    IF supplied->f_name IS NULL OR supplied->f_name='null'::jsonb OR NOT EXISTS (
      SELECT 1 FROM pg_temp.reviewed_fact f JOIN pg_temp.observed_source s USING(batch_key,row_no,url)
      WHERE f.batch_key=batch AND f.row_no=n AND f.name=f_name AND f.value=supplied->f_name
        AND s.observed_on=as_of AND s.url ~ '^https://[a-z0-9.-]+/' AND length(s.body)>=250
    ) THEN
      RAISE EXCEPTION USING ERRCODE='P7005', MESSAGE='missing exact reviewed fact: ' || f_name;
    END IF;
  END LOOP;

  -- Unique indexes also reject a concurrent duplicate rather than applying an upsert.
  INSERT INTO pg_temp.catalog_award (slug,programme_key,cycle_key,canonical_source,status)
  VALUES (slug_value,supplied->>'programmeKey',supplied->>'cycleKey',canonical,'draft');
  UPDATE pg_temp.catalog_award SET status='live',strict_verified=true WHERE slug=slug_value AND status='draft';
  INSERT INTO pg_temp.publish_audit VALUES(batch,n,slug_value,stage.review_hash);
  RETURN slug_value;
END;
$$;

CREATE FUNCTION pg_temp.assert_true(verdict boolean, assertion text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF verdict IS DISTINCT FROM true THEN RAISE EXCEPTION 'failed: %', assertion; END IF;
END;
$$;

-- Completely fictitious award data; always uses a fixed review date.
WITH seed AS (
 SELECT n, jsonb_build_object(
   'slug', CASE WHEN n=6 THEN 'fixture-award-1' ELSE 'fixture-award-'||n END,
   'programmeKey', CASE WHEN n=8 THEN 'fixture-programme-1' ELSE 'fixture-programme-'||n END,
   'cycleKey','fixture-cycle-1',
   'officialUrl', CASE WHEN n=7 THEN 'https://www.example.invalid/award-1?utm_test=1' ELSE 'https://example.invalid/award-'||n END,
   'applicationUrl','https://apply.example.invalid/award-'||n,
   'opens','2026-11-01',
   'deadline', CASE WHEN n=5 THEN '2026-12-03' ELSE '2027-01-31' END,
   'portalStatus','open','portalCheckedOn','2026-12-03','funding','partial','eligibleCountries',jsonb_build_array('NG')
 ) r
 FROM generate_series(1,10) AS g(n)
)
INSERT INTO staged_award SELECT 'fixture-december',n,r,pg_temp.record_hash(r) FROM seed;

INSERT INTO observed_source
 SELECT batch_key,row_no,record->>'officialUrl','2026-12-03',repeat('Synthetic primary evidence. ',20)
 FROM staged_award
 UNION ALL
 SELECT batch_key,row_no,
   CASE WHEN row_no=9 THEN (record->>'officialUrl') || '#different-fragment' ELSE record->>'applicationUrl' END,
   CASE WHEN row_no=10 THEN date '2026-12-02' ELSE date '2026-12-03' END,
   repeat('Synthetic secondary evidence. ',20)
 FROM staged_award WHERE row_no<>2;

INSERT INTO reviewed_fact
 SELECT a.batch_key,a.row_no, f, a.record->f,
   CASE WHEN f IN ('applicationUrl','portalStatus') THEN a.record->>'applicationUrl' ELSE a.record->>'officialUrl' END
 FROM staged_award a CROSS JOIN unnest(ARRAY['portalStatus','opens','deadline','funding','eligibleCountries','officialUrl','applicationUrl']) AS facts(f)
 WHERE a.row_no NOT IN(2,9) AND NOT (a.row_no=3 AND f='funding');

DO $$
DECLARE
  r pg_temp.staged_award%ROWTYPE;
  chosen text;
  expected text;
BEGIN
  SELECT * INTO r FROM pg_temp.staged_award WHERE row_no=1;
  chosen := pg_temp.promote_award(r.batch_key,r.row_no,r.record,date '2026-12-03');
  PERFORM pg_temp.assert_true(chosen='fixture-award-1', 'valid award promoted from approved revision');
  PERFORM pg_temp.assert_true(EXISTS (SELECT 1 FROM pg_temp.catalog_award WHERE slug=chosen AND status='live' AND strict_verified), 'promoted row strictly verified and live');
  PERFORM pg_temp.assert_true(EXISTS (SELECT 1 FROM pg_temp.publish_audit WHERE slug=chosen AND review_hash=r.review_hash), 'matching audit record');

  FOR r IN SELECT * FROM pg_temp.staged_award WHERE row_no>1 ORDER BY row_no LOOP
    expected := CASE r.row_no WHEN 2 THEN 'P7004' WHEN 3 THEN 'P7005' WHEN 4 THEN 'P7002'
      WHEN 5 THEN 'P7003' WHEN 9 THEN 'P7004' WHEN 10 THEN 'P7004' ELSE '23505' END;
    BEGIN
      PERFORM pg_temp.promote_award(r.batch_key,r.row_no,
        CASE WHEN r.row_no=4 THEN jsonb_set(r.record,'{funding}','"full"') ELSE r.record END,date '2026-12-03');
      RAISE EXCEPTION 'row % unexpectedly published',r.row_no;
    EXCEPTION WHEN OTHERS THEN
      IF SQLSTATE<>expected THEN RAISE; END IF;
      RAISE NOTICE 'PASS row % rejected as expected (%)',r.row_no,expected;
    END;
  END LOOP;
  BEGIN
    UPDATE pg_temp.staged_award SET record='{}'::jsonb WHERE row_no=1;
    RAISE EXCEPTION 'approved evidence unexpectedly mutable';
  EXCEPTION WHEN SQLSTATE 'P7001' THEN
    RAISE NOTICE 'PASS revision is immutable';
  END;
  PERFORM pg_temp.assert_true((SELECT count(*) FROM pg_temp.catalog_award)=1, 'held rows write no catalogue entries');
  PERFORM pg_temp.assert_true((SELECT count(*) FROM pg_temp.publish_audit)=1, 'held rows write no publication audit');
END;
$$;

ROLLBACK;
DO $$
BEGIN
  IF to_regclass('pg_temp.catalog_award') IS NOT NULL OR
      to_regclass('pg_temp.publish_audit') IS NOT NULL OR
      to_regclass('pg_temp.staged_award') IS NOT NULL OR
      to_regprocedure('pg_temp.promote_award(text,integer,jsonb,date)') IS NOT NULL THEN
    RAISE EXCEPTION 'rollback left behind test objects';
  END IF;
  RAISE NOTICE 'PASS transaction rollback removed test objects and published row';
END;
$$;
