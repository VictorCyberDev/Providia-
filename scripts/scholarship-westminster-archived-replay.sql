\set ON_ERROR_STOP on
-- Review replay ONLY: actual archived public documents, synthetic approval identity and exact disposable DB.
CREATE TEMP TABLE westminster_archive_packet(payload jsonb NOT NULL);
INSERT INTO westminster_archive_packet VALUES (:'review_packet'::jsonb);
DO $$
BEGIN
  IF current_database()<>'fixture' OR
    (SELECT payload->>'state' FROM westminster_archive_packet)<>'integrity_sealed_archive_for_review_only' OR
    (SELECT payload->>'productionApproval' FROM westminster_archive_packet)<>'false' OR
    (SELECT payload->'capture'->'candidate'->>'checkedDay' FROM westminster_archive_packet)<>CURRENT_DATE::text
  THEN RAISE EXCEPTION 'must run in the disposable database on the archive UTC day with explicit no-production approval'; END IF;
END; $$;

WITH packet AS (
  SELECT payload->'capture'->'candidate' candidate,payload->'capture'->'observations' observations,
    payload->'duplicateReconciliation'->'completeEarlierSameDayInventory' inventory
  FROM westminster_archive_packet
), reviewed_candidate AS (
  SELECT observations,inventory,(candidate-'approved'-'published'-'state'-'checkedDay'-'evidenceAttribution'-'releaseBlockers'-'applicationSteps')
    || jsonb_build_object(
      'intakeBatch','scholarship-v1:fixture-archived-westminster','intakeRow','1','status','expired',
      'lastVerified',CURRENT_DATE,'requirements','[]'::jsonb,
      'summary','Current Westminster doctoral researchers can seek support for eligible conference, training, or research-community costs. This is not tuition funding.',
      'article',jsonb_build_object(
        'dek','Research activity funding for current University of Westminster doctoral researchers.',
        'whoFor',jsonb_build_array(candidate->>'eligibilityNote'),
        'whatYouGet',candidate->>'amountText','howToApply',candidate->'applicationSteps',
        'tips','Build in time for the institution to sign off before the official 5 p.m. cutoff. Check local time with Westminster.',
        'commonMistake','Submitting a tuition funding request or applying without school sign-off.',
        'typicalTimeline','Call opened 2 November 2026 and closes 29 January 2027 at the published 5 p.m. cutoff.')
    ) record
  FROM packet
), facts AS (
  SELECT record,observations,inventory,jsonb_build_object(
    'status','open','opens_on',record->'opens','deadline',record->'deadline',
    'funding',jsonb_build_object('type',record->'funding','amountText',record->'amountText'),
    'eligibility',jsonb_build_object('countries',record->'eligibleCountries','note',record->'eligibilityNote','minCgpa',null),
    'requirements',record->'requirements','official_url',record->'officialUrl','application_url',record->'applicationUrl'
  ) supported FROM reviewed_candidate
), approved_fixture AS (
  SELECT record,jsonb_build_object(
    'reviewer','fixture-only-archive-replay-no-production-approval',
    'catalogueInventorySha256',inventory->>'digest','editorialCommit',inventory->>'editorialCommit',
    'catalogueCheckedOn',inventory->>'capturedOn','portalStatus','open','portalCheckedOn',CURRENT_DATE,
    'observations',(
      SELECT jsonb_agg(jsonb_build_object(
        'url',src->>'sourceUrl','observedOn',left(src->>'checkedAtUtc',10),
        'httpStatus',src->'httpStatus','sha256',src->'collectorTextSha256',
        'facts',CASE src->>'archiveFile' WHEN '01-award.html' THEN supported
          ELSE jsonb_build_object('eligibility',supported->'eligibility') END
      ))
      FROM jsonb_array_elements(observations) AS docs(src)
      WHERE src->>'outcome'='needs_fact_review' AND src->>'archiveFile' IN ('01-award.html','02-funding-index.html')
    ),
    'fieldSource',(SELECT jsonb_object_agg(key,record->>'officialUrl') FROM jsonb_object_keys(supported) AS keys(key))
  ) AS ctx FROM facts
)
INSERT INTO private.scholarship_batch_revision_v1(batch_key,row_no,record,review_context,review_sha256,approved_at)
SELECT record->>'intakeBatch',1,record,ctx,encode(sha256(convert_to(jsonb_build_array(record,ctx)::text,'UTF8')),'hex'),transaction_timestamp()
FROM approved_fixture;

DO $$
DECLARE c text;
BEGIN
  c:=private.publish_sealed_scholarship_v1('scholarship-v1:fixture-archived-westminster',1,
      (SELECT review_sha256 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-archived-westminster' AND row_no=1));
  IF c IS DISTINCT FROM 'cycle:westminster-globally-engaged-research-doctoral-scholarship-call-2-2027' OR
    NOT EXISTS(SELECT 1 FROM public.opportunity_cycle_editorial_state e WHERE e.cycle_id=c AND e.strict_verified AND e.editorial_state='published') OR
    NOT EXISTS(SELECT 1 FROM public.opportunity_fact_evidence f JOIN public.opportunity_source_snapshots s ON s.id=f.snapshot_id
      WHERE f.cycle_id=c AND f.fact_key='application_url' AND s.content_hash=(
        SELECT payload->'capture'->'observations'->0->>'collectorTextSha256' FROM westminster_archive_packet
      ))
  THEN RAISE EXCEPTION 'archived receipt did not bind to successfully published fixture cycle'; END IF;
  RAISE NOTICE 'PASS archived Westminster data promoted in disposable replica with actual source digest and explicit fixture-only approval';
  BEGIN
    -- Exact existing collector write method carries the same approved record except lastVerified.
    UPDATE public.collected_opportunities SET record=jsonb_set(record,'{lastVerified}',to_jsonb((CURRENT_DATE+1)::text)),updated_at=now()
      WHERE domain_cycle_id=c;
    RAISE EXCEPTION 'test expected current draft to reject the collector-only next-date update';
  EXCEPTION WHEN OTHERS THEN
    IF position('managed scholarship needs matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
    RAISE NOTICE 'PASS repro: current sealed guard blocks only-lastVerified change, so recheck compatibility remains a real release blocker';
  END;
END; $$;

SET LOCAL ROLE anon;
DO $$
DECLARE item public.collected_opportunities%ROWTYPE;
BEGIN
  SELECT * INTO item FROM public.collected_opportunities WHERE slug='westminster-globally-engaged-research-doctoral-scholarship-call-2-2027';
  IF NOT FOUND OR item.status<>'live' OR item.deadline<>date '2027-01-29' OR
    item.record->>'type' IS DISTINCT FROM 'scholarship' OR item.record->>'funding' IS DISTINCT FROM 'partial' OR
    position('Current Westminster doctoral researchers' IN item.record->>'summary')=0 OR
    position('not tuition funding' IN item.record->>'summary')=0 OR
    jsonb_array_length(item.record->'article'->'howToApply')<>3 OR
    position('Application-Form.docx' IN item.record->>'applicationUrl')=0 OR
    (item.record->'sources'->>0) IS DISTINCT FROM (item.record->>'officialUrl') THEN
      RAISE EXCEPTION 'anonymous preview response did not include exact eligibility, funding and application path';
  END IF;
  RAISE NOTICE 'PASS anonymous runtime-style preview: existing students, partial award, January cutoff, official form and complete manual steps';
END; $$;
RESET ROLE;
ROLLBACK;

DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='westminster-globally-engaged-research-doctoral-scholarship-call-2-2027') OR
    EXISTS(SELECT 1 FROM public.opportunity_cycles WHERE id LIKE 'cycle:westminster-globally-engaged-research-doctoral%') OR
    to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL OR
    (SELECT count(*) FROM public.collected_opportunities)<>1 THEN
    RAISE EXCEPTION 'actual archived replay created unexpected persistent writes';
  END IF;
  RAISE NOTICE 'PASS archived replay completely rolled back; unrelated preexisting row preserved';
END; $$;
