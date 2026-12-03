-- Appended to the production-intent transaction in disposable PostgreSQL CI only.
-- All entities and observations below are synthetic.
WITH seed AS (
  SELECT n,jsonb_build_object(
    'intakeBatch','scholarship-v1:fixture-parity','intakeRow',n::text,'status','expired',
    'slug','parity-sealed-award-'||n,
    'title',CASE WHEN n=4 THEN 'The Fixture Parity Scholarship for Example 2027' ELSE 'The Fixture Parity Scholarship for Sample '||n||' 2027' END,
    'provider','Parity Fixture Sponsor','type','scholarship','hostCountry','BE',
    'summary','Synthetic award details for guard acceptance.',
    'feeNote','Synthetic fee disclosed.', 'eligibilityNote','Fictitious enrolled applicants.',
    'levels','["postgraduate"]'::jsonb,'fields','["any"]'::jsonb,
    'funding','partial','amountText','Synthetic fee waiver',
    'eligibleCountries','["NG"]'::jsonb,'requirements','[]'::jsonb,
    'opens',CURRENT_DATE-2,'deadline',CURRENT_DATE+30,'lastVerified',CURRENT_DATE,
    'officialUrl','https://fixture.example.invalid/college/'||n,
    'applicationUrl','https://fixture.example.invalid/apply/'||n,
    'sources',jsonb_build_array('https://fixture.example.invalid/college/'||n,'https://fixture.example.invalid/apply/'||n),
    'domain',jsonb_build_object(
      'providerId','provider:parity-fixture-sponsor','providerSlug','parity-fixture-sponsor',
      'programmeId','programme:parity-fixture-sponsor:parity-award-'||n,'programmeSlug','parity-award-'||n,
      'cycleId','cycle:parity-sealed-award-'||n,'cycleKey','2027','kind','scholarship',
      'legacySlug',CASE WHEN n=3 THEN 'inconsistent' ELSE 'parity-sealed-award-'||n END)
  ) record
  FROM generate_series(1,4) AS cases(n)
), observed AS (
  SELECT n,record,jsonb_build_object(
    'reviewer','parity-fixture-reviewer','portalStatus','open','portalCheckedOn',CURRENT_DATE,
    'catalogueCheckedOn',CURRENT_DATE,'catalogueInventorySha256',repeat('a',64),'editorialCommit',repeat('b',40),
    'observations',jsonb_build_array(
      jsonb_build_object('url',record->'officialUrl','observedOn',CURRENT_DATE,'httpStatus',200,'sha256',repeat('c',64),
        'facts',jsonb_build_object(
          'status','open','opens_on',record->'opens','deadline',record->'deadline',
          'funding',jsonb_build_object('type',record->'funding','amountText',record->'amountText'),
          'eligibility',jsonb_build_object('countries',record->'eligibleCountries','note',record->'eligibilityNote','minCgpa',null),
          'requirements',record->'requirements','official_url',record->'officialUrl')),
      jsonb_build_object('url',record->'applicationUrl','observedOn',CURRENT_DATE,'httpStatus',200,'sha256',repeat('d',64),
        'facts',CASE WHEN n=2 THEN '{}'::jsonb ELSE jsonb_build_object('application_url',record->'applicationUrl') END)),
    'fieldSource',jsonb_build_object(
      'status',record->'officialUrl','opens_on',record->'officialUrl','deadline',record->'officialUrl',
      'funding',record->'officialUrl','eligibility',record->'officialUrl','requirements',record->'officialUrl',
      'official_url',record->'officialUrl','application_url',record->'applicationUrl')
  ) review_context
  FROM seed
)
INSERT INTO private.scholarship_batch_revision_v1 (batch_key,row_no,record,review_context,review_sha256,approved_at)
 SELECT 'scholarship-v1:fixture-parity',n,record,review_context,
   encode(sha256(convert_to(jsonb_build_array(record,review_context)::text,'UTF8')),'hex'),transaction_timestamp()
 FROM observed;

DO $$
DECLARE
  c text;
  candidate private.scholarship_batch_revision_v1%ROWTYPE;
BEGIN
  FOR candidate IN SELECT * FROM private.scholarship_batch_revision_v1 ORDER BY row_no LOOP
    CASE candidate.row_no
    WHEN 1 THEN
      c := private.publish_sealed_scholarship_v1(candidate.batch_key,candidate.row_no,candidate.review_sha256);
      IF c IS DISTINCT FROM 'cycle:parity-sealed-award-1' OR NOT EXISTS (
        SELECT 1 FROM public.collected_opportunities x JOIN public.opportunity_cycle_editorial_state e ON e.cycle_id=x.domain_cycle_id
        WHERE x.slug='parity-sealed-award-1' AND x.status='live' AND x.domain_sync_error IS NULL
          AND e.strict_verified AND e.editorial_state='published'
          AND x.record=jsonb_set(candidate.record,'{status}','"live"')
      ) THEN RAISE EXCEPTION 'stable domain production-intent promotion failed'; END IF;
      RAISE NOTICE 'PASS actual collector sync leaves sealed stable domain identical; actual M3 observer verifies/publishes';
    WHEN 2 THEN
      BEGIN
        PERFORM private.publish_sealed_scholarship_v1(candidate.batch_key,candidate.row_no,candidate.review_sha256);
        RAISE EXCEPTION 'missing application evidence unexpectedly promoted';
      EXCEPTION WHEN OTHERS THEN
        IF position('primary observation: application_url' IN SQLERRM)=0 THEN RAISE; END IF;
      END;
      RAISE NOTICE 'PASS false application evidence held and partial writes rolled back';
    WHEN 3 THEN
      BEGIN
        PERFORM private.publish_sealed_scholarship_v1(candidate.batch_key,candidate.row_no,candidate.review_sha256);
        RAISE EXCEPTION 'invalid sealed domain unexpectedly promoted';
      EXCEPTION WHEN OTHERS THEN
        IF position('typed award identity' IN SQLERRM)=0 THEN RAISE; END IF;
      END;
      RAISE NOTICE 'PASS unstable domain identity rejected before collector sync';
    WHEN 4 THEN
      BEGIN
        INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
        VALUES(candidate.record->>'slug','live',jsonb_set(candidate.record,'{status}','"live"'),
          private.scholarship_source_key_v1(candidate.record->>'officialUrl'),'fixture parity example',CURRENT_DATE+30);
        RAISE EXCEPTION 'raw live insert unexpectedly promoted';
      EXCEPTION WHEN OTHERS THEN
        IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
      END;
      RAISE NOTICE 'PASS migrated guard blocked direct raw publication after the actual collector trigger';
    END CASE;
  END LOOP;
  IF (SELECT count(*) FROM public.collected_opportunities)<>2 OR (SELECT count(*) FROM private.scholarship_batch_publication_v1)<>1 OR
    EXISTS(SELECT 1 FROM public.opportunity_cycles WHERE id IN ('cycle:parity-sealed-award-2','cycle:parity-sealed-award-3','cycle:parity-sealed-award-4'))
  THEN RAISE EXCEPTION 'rejection left collector, audit, or canonical writes'; END IF;
  IF has_function_privilege('anon','private.publish_sealed_scholarship_v1(text,int,text)','EXECUTE') OR
     has_function_privilege('service_role','private.publish_sealed_scholarship_v1(text,int,text)','EXECUTE') OR
     has_table_privilege('anon','private.scholarship_batch_revision_v1','SELECT') THEN
    RAISE EXCEPTION 'private sealed intake leaked to client roles';
  END IF;
END; $$;

SET LOCAL ROLE anon;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.collected_opportunities)<>2 THEN
    RAISE EXCEPTION 'actual RLS policy did not return the legacy and newly published synthetic outputs';
  END IF;
  RAISE NOTICE 'PASS actual catalogue RLS exposes published synthetic row without private intake permissions';
END; $$;
RESET ROLE;

ROLLBACK;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.collected_opportunities)<>1
    OR EXISTS(SELECT 1 FROM public.opportunity_cycles WHERE id LIKE 'cycle:parity-sealed-award-%')
    OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL THEN
    RAISE EXCEPTION 'production parity rollback left side effects';
  END IF;
  RAISE NOTICE 'PASS parity rollback preserved the original unmanaged row and removed all new intake data';
END; $$;
