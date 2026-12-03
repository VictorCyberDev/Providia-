\set ON_ERROR_STOP on
CREATE TEMP TABLE sophie_archive(value jsonb) ON COMMIT DROP;
INSERT INTO sophie_archive VALUES (:'review_packet'::jsonb);
DO $$
DECLARE v jsonb; valid_source_count int;
BEGIN
 SELECT value INTO STRICT v FROM sophie_archive;
 IF current_database()<>'fixture' OR v->>'checkedDayUtc' IS DISTINCT FROM CURRENT_DATE::text
   OR v->'approved'<>'false'::jsonb OR v->'published'<>'false'::jsonb THEN
   RAISE EXCEPTION 'disposable same-day unapproved evidence only';
 END IF;
 SELECT count(*) INTO valid_source_count
 FROM jsonb_array_elements(v->'observations') AS x(item)
 WHERE x.item->>'httpStatus'='200' AND x.item->>'sourceUrl'=x.item->>'finalUrl'
 AND x.item->>'artifactByteSha256' ~ '^[0-9a-f]{64}$'
 AND (x.item->>'collectorTextSha256' ~ '^[0-9a-f]{64}$'
   OR (x.item->>'id' IN ('form','notice') AND x.item->>'outcome'='review_only'
       AND x.item->'collectorTextSha256'='null'::jsonb))
 AND left(x.item->>'checkedAtUtc',10)=CURRENT_DATE::text;
 IF valid_source_count<>5
  OR v->>'applicationUrl' IS DISTINCT FROM 'https://www.fondation-hadamard.fr/fr/forms/sophie-germain-master-scholarships-v1/'
  OR v->>'deadlineParis' IS DISTINCT FROM '2027-01-24T23:59:00+01:00'
  OR (v->>'deadlineParis')::timestamptz IS DISTINCT FROM '2027-01-24T22:59:00Z'::timestamptz
  OR v->>'refereeDeadlineLocalDate' IS DISTINCT FROM '2027-01-31'
  OR v->'distinctOfficialNotice' IS DISTINCT FROM 'true'::jsonb
  OR v->'independentPublisherDeadline' IS DISTINCT FROM 'false'::jsonb
 THEN RAISE EXCEPTION 'invalid source receipts, application vs referee role, clock conversion, or provenance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o
   WHERE o->>'id'='form' AND o->>'finalUrl'=v->>'applicationUrl') THEN
   RAISE EXCEPTION 'expected receipt for exact V1 form'; END IF;
 RAISE NOTICE 'PASS exact five official receipts and V1 form; confirmed Jan 24 applicant cutoff is separate from Jan 31 referees';
 RAISE NOTICE 'PASS official notice corroborates calendar; mirrored host page is not misclassified as independent publisher';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('sophie-germain-master-2027-wave-1','live',jsonb_build_object('slug','sophie-germain-master-2027-wave-1','status','live','officialUrl',v->>'officialUrl','deadline','2027-01-24','intakeBatch','scholarship-v1:fixture-sophie','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'sophie germain master wave 1','2027-01-24');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-sophie')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='sophie-germain-master-2027-wave-1')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='sophie-germain-master-2027-wave-1')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.sophie_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved Sophie candidate suppressed; clean rollback';
END; $$;

   OR (x.item->>'id' IN ('form','notice') AND x.item->>'outcome'='review_only'
       AND x.item->'collectorTextSha256'='null'::jsonb))
 AND left(x.item->>'checkedAtUtc',10)=CURRENT_DATE::text;
 IF valid_source_count<>5
  OR v->>'applicationUrl' IS DISTINCT FROM 'https://www.fondation-hadamard.fr/fr/forms/sophie-germain-master-scholarships-v1/'
  OR v->>'deadlineParis' IS DISTINCT FROM '2027-01-24T23:59:00+01:00'
  OR (v->>'deadlineParis')::timestamptz IS DISTINCT FROM '2027-01-24T22:59:00Z'::timestamptz
  OR v->>'refereeDeadlineLocalDate' IS DISTINCT FROM '2027-01-31'
  OR v->'distinctOfficialNotice' IS DISTINCT FROM 'true'::jsonb
  OR v->'independentPublisherDeadline' IS DISTINCT FROM 'false'::jsonb
 THEN RAISE EXCEPTION 'invalid source receipts, application vs referee role, clock conversion, or provenance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o
   WHERE o->>'id'='form' AND o->>'finalUrl'=v->>'applicationUrl') THEN
   RAISE EXCEPTION 'expected receipt for exact V1 form'; END IF;
 RAISE NOTICE 'PASS exact five official receipts and V1 form; confirmed Jan 24 applicant cutoff is separate from Jan 31 referees';
 RAISE NOTICE 'PASS official notice corroborates calendar; mirrored host page is not misclassified as independent publisher';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('sophie-germain-master-2027-wave-1','live',jsonb_build_object('slug','sophie-germain-master-2027-wave-1','status','live','intakeBatch','scholarship-v1:fixture-sophie','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'sophie germain master wave 1','2027-01-24');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-sophie')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='sophie-germain-master-2027-wave-1')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='sophie-germain-master-2027-wave-1')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.sophie_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved Sophie candidate suppressed; clean rollback';
END; $$;
