\set ON_ERROR_STOP on
CREATE TEMP TABLE alberta_archive(value jsonb) ON COMMIT DROP;
INSERT INTO alberta_archive VALUES (:'review_packet'::jsonb);
DO $$
DECLARE v jsonb; valid_source_count int;
BEGIN
 SELECT value INTO STRICT v FROM alberta_archive;
 IF current_database()<>'fixture' OR v->>'checkedDayUtc' IS DISTINCT FROM CURRENT_DATE::text
   OR v->'approved'<>'false'::jsonb OR v->'published'<>'false'::jsonb THEN
   RAISE EXCEPTION 'disposable same-day unapproved evidence only';
 END IF;
 SELECT count(*) INTO valid_source_count
 FROM jsonb_array_elements(v->'observations') AS x(item)
 WHERE x.item->>'httpStatus'='200' AND x.item->>'sourceUrl'=x.item->>'finalUrl'
 AND x.item->>'artifactByteSha256' ~ '^[0-9a-f]{64}$'
 AND x.item->>'collectorTextSha256' ~ '^[0-9a-f]{64}$'
 AND left(x.item->>'checkedAtUtc',10)=CURRENT_DATE::text;
 IF valid_source_count<>3
  OR v->>'deadlineEdmonton' IS DISTINCT FROM '2027-01-10T23:59:00-07:00'
  OR (v->>'deadlineEdmonton')::timestamptz IS DISTINCT FROM '2027-01-11T06:59:00Z'::timestamptz
  OR (v->>'routeOpen') IS DISTINCT FROM 'true'
  OR v->>'opensLocalDate' IS DISTINCT FROM '2026-10-01'
  OR v->'sameProviderCorroboration' IS DISTINCT FROM 'true'::jsonb
  OR v->'independentPublisherDeadline' IS DISTINCT FROM 'false'::jsonb
 THEN RAISE EXCEPTION 'invalid source receipts, two different dates, clock conversion, or provenance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o
   WHERE o->>'id'='hub' AND o->>'finalUrl'=v->>'applicationUrl') THEN
   RAISE EXCEPTION 'expected receipt for the exact official international admissions procedure'; END IF;
 RAISE NOTICE 'PASS three official Awards Hub receipts, January cutoff, shared programme route and no independent publisher';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('alberta-presidents-international-distinction-2027','live',jsonb_build_object('slug','alberta-presidents-international-distinction-2027','status','live','officialUrl',v->>'officialUrl','deadline','2027-01-10','intakeBatch','scholarship-v1:fixture-alberta','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'alberta master','2027-01-10');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-alberta')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='alberta-presidents-international-distinction-2027')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='alberta-presidents-international-distinction-2027')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.alberta_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved Radboud candidate suppressed; clean rollback';
END; $$;
