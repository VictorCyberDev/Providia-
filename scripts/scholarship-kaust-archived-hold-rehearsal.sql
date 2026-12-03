\set ON_ERROR_STOP on
-- Only appended after the review draft transaction is open in the disposable replica.
CREATE TEMP TABLE kaust_review_packet(body jsonb NOT NULL) ON COMMIT DROP;
INSERT INTO kaust_review_packet VALUES (:'review_packet'::jsonb);

DO $$
BEGIN
  IF current_database() <> 'fixture' OR NOT EXISTS (SELECT 1 FROM kaust_review_packet WHERE
    body->>'state'='integrity_sealed_public_source_archive_for_review_only'
    AND body->>'productionApproval'='false' AND body->>'published'='false'
    AND body->>'recordedOnUtc'=CURRENT_DATE::text
    AND body->'archiveRun'->>'runId'='47107128127'
    AND body->'artifact'->>'id'='15721181669')
  THEN RAISE EXCEPTION 'archive replay requires its exact captured UTC day, fixture DB and unapproved record'; END IF;
END; $$;

CREATE TEMP TABLE kaust_fact_sources ON COMMIT DROP AS
SELECT row->>'id' source_id, row->>'sourceUrl' source_url, row->>'collectorTextSha256' content_hash, row->>'checkedAtUtc' checked_at,
  CASE row->>'id'
    WHEN 'kaustTimeline' THEN 'tentative_round_calendar'
    WHEN 'kaustFunding' THEN 'fellowship_benefits'
    WHEN 'kaustFAQ' THEN 'application_fee_and_fellowship_route'
    WHEN 'kaustEligibility' THEN 'graduate_admissions_eligibility'
    WHEN 'kaustApply' THEN 'fall_2027_application_portal'
  END review_scope
FROM kaust_review_packet p CROSS JOIN LATERAL jsonb_array_elements(p.body->'observations') AS rows(row)
WHERE row->>'id' IN ('kaustTimeline','kaustFunding','kaustFAQ','kaustEligibility','kaustApply')
  AND row->>'httpStatus'='200' AND row->>'sourceUrl'=row->>'finalUrl'
  AND row->>'collectorTextSha256' ~ '^[0-9a-f]{64}$'
  AND left(row->>'checkedAtUtc',10)=CURRENT_DATE::text;

CREATE TEMP TABLE kaust_candidate_review ON COMMIT DROP AS
WITH p AS (
 SELECT row AS r FROM kaust_review_packet p CROSS JOIN LATERAL jsonb_array_elements(p.body->'candidates') AS rows(row)
 WHERE row->>'key'='kaust/graduate-fellowship/fall-2027-r2' AND row->>'status'='archive_ready_for_fact_review'
)
SELECT r AS packet,
  jsonb_build_object(
    'slug','kaust-graduate-fellowship-fall-2027-round-2','title','KAUST Graduate Fellowship – Fall 2027, Round 2',
    'provider','King Abdullah University of Science and Technology','type','scholarship','hostCountry','SA',
    'summary','Admission-linked fellowship for eligible Fall 2027 graduate applicants. January 3 is the tentative Round 2 calendar date; KAUST has not published a cutoff hour.',
    'status','expired','intakeBatch','scholarship-v1:fixture-kaust-archive','intakeRow','1',
    'applicationUrl',r->>'applicationUrl','officialUrl',r->>'officialUrl',
    'opens',r->>'opensOn','deadline',r->>'closesOn',
    'deadlineNote','Tentative provider schedule; no cutoff hour published. Apply early and reconfirm the date with KAUST.',
    'lastVerified',CURRENT_DATE,
    'levels','["postgraduate"]'::jsonb,'fields','["any"]'::jsonb,'requirements','[]'::jsonb,
    'funding','full','amountText',r->>'funding','feeNote',r->>'fees',
    'eligibleCountries','any','eligibilityNote',r->>'eligibility',
    'sources',jsonb_build_array(r->>'officialUrl',r->'fieldSources'->>'funding',r->'fieldSources'->>'feesAndAwardRoute',r->>'applicationUrl'),
    'domain',jsonb_build_object('providerSlug','kaust','providerId','provider:kaust',
      'programmeSlug','graduate-fellowship','programmeId','programme:kaust:graduate-fellowship',
      'cycleKey','fall-2027-round-2','cycleId','cycle:kaust-graduate-fellowship-fall-2027-round-2',
      'kind','scholarship','legacySlug','kaust-graduate-fellowship-fall-2027-round-2')
  ) candidate,
  jsonb_build_object('open_date','published_tentative_schedule','deadline','published_tentative_schedule',
    'cutoff_time','not_published','admission_route','verified_public_entrypoint',
    'fee','confirmed_no_application_fee','funding','verified_conditional_admission_linked',
    'approval','not_approved','independentConfirmedDeadline',false) dispositions
FROM p;

-- Acceptance rules for this REHEARSAL only. No production DDL and no policy change.
CREATE FUNCTION pg_temp.require_confirmed_deadline_for_archive_replay(schedule jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF schedule->>'deadline' IS DISTINCT FROM 'confirmed_current_cycle' OR
     schedule->'independentConfirmedDeadline' IS DISTINCT FROM 'true'::jsonb THEN
     RAISE EXCEPTION USING ERRCODE='P7601',
       MESSAGE='strict release hold: organizer labels calendar tentative; no independent confirmed Round 2 deadline';
  END IF;
  -- This replay accepts a confirmed calendar without claiming an unpublished cutoff hour.
END; $$;

DO $$
DECLARE review record;
BEGIN
  SELECT * INTO STRICT review FROM kaust_candidate_review;
  IF (SELECT count(*) FROM kaust_fact_sources)<>5 OR (SELECT count(DISTINCT content_hash) FROM kaust_fact_sources)<>5 OR
     NOT EXISTS(SELECT 1 FROM kaust_fact_sources WHERE review_scope='fall_2027_application_portal'
       AND source_url=review.candidate->>'applicationUrl')
  THEN RAISE EXCEPTION 'missing five distinct official evidence receipts and actual portal'; END IF;
  IF review.candidate->>'opens' IS DISTINCT FROM '2026-09-28'
    OR review.candidate->>'deadline' IS DISTINCT FROM '2027-01-03'
    OR review.packet->'providerCutoffHour' IS DISTINCT FROM 'null'::jsonb
    OR review.packet->>'timelineQualification' NOT ILIKE '%tentative%'
    OR review.candidate->>'deadlineNote' NOT ILIKE '%no cutoff hour%'
    OR review.candidate->>'applicationUrl' IS DISTINCT FROM 'https://apply.kaust.edu.sa/apply/'
    OR review.candidate->>'feeNote' NOT ILIKE '%No fee to submit graduate application%'
    OR review.candidate->>'feeNote' NOT ILIKE '%partnership%'
    OR review.candidate->>'amountText' NOT ILIKE '%US$20,000%'
    OR review.candidate->>'eligibilityNote' NOT ILIKE '%3.0/4%'
  THEN RAISE EXCEPTION 'review projection mismatches exact fee, benefit, eligibility or tentative cutoff wording'; END IF;
  RAISE NOTICE 'PASS held preview projection uses five archive-bound receipts; exact portal, graduate eligibility, admission-linked funding, no fee and tentative January 3/no published hour';

  BEGIN
    PERFORM pg_temp.require_confirmed_deadline_for_archive_replay(review.dispositions);
    RAISE EXCEPTION 'tentative award unexpectedly qualified for strict release';
  EXCEPTION WHEN SQLSTATE 'P7601' THEN
    RAISE NOTICE 'PASS deliberate strict entitlement hold: tentative calendar and no independent confirmed deadline, regardless of 200 application portal';
  END;

  -- A confirmed test control can pass the schedule predicate without inventing a cutoff hour.
  PERFORM pg_temp.require_confirmed_deadline_for_archive_replay(
    '{"deadline":"confirmed_current_cycle","independentConfirmedDeadline":true,"cutoff_time":"not_published"}'::jsonb);
  RAISE NOTICE 'PASS separate confirmed-calendar control does not require inventing a cutoff hour';

  -- No archive contains production review identity or a genuine seal. Try exact underlying guard only in fixture.
  BEGIN
    INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
    VALUES(review.candidate->>'slug','live',jsonb_set(review.candidate,'{status}','"live"'),
      private.scholarship_source_key_v1(review.candidate->>'officialUrl'),'kaust graduate fellowship fall round 2',
      (review.candidate->>'deadline')::date);
    RAISE EXCEPTION 'held KAUST leaked into review or publication';
  EXCEPTION WHEN OTHERS THEN
    IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
  END;
  IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-kaust-archive') OR
     EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug=review.candidate->>'slug') OR
     EXISTS(SELECT 1 FROM public.opportunity_cycles WHERE id=review.candidate->'domain'->>'cycleId')
  THEN RAISE EXCEPTION 'unapproved archived award produced a seal, publication or canonical row'; END IF;
  RAISE NOTICE 'PASS deployed-shape guard rejects raw promotion and leaves no approved hash or canonical cycle';
END; $$;

DO $$
BEGIN
 IF has_table_privilege('anon','private.scholarship_batch_revision_v1','SELECT') THEN
   RAISE EXCEPTION 'anonymous role gained private approval data';
 END IF;
END; $$;

SET LOCAL ROLE anon;
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='kaust-graduate-fellowship-fall-2027-round-2')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
  THEN RAISE EXCEPTION 'anonymous catalogue did not suppress held KAUST or altered legacy browser access'; END IF;
  RAISE NOTICE 'PASS anonymous catalogue suppresses tentative KAUST and preserves original live row';
END; $$;
RESET ROLE;

ROLLBACK;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.collected_opportunities)<>1
   OR to_regclass('pg_temp.kaust_candidate_review') IS NOT NULL
   OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
 THEN RAISE EXCEPTION 'replay left fixture data'; END IF;
 RAISE NOTICE 'PASS complete KAUST fixture rollback; production untouched';
END; $$;
