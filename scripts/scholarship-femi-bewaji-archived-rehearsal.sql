\set ON_ERROR_STOP on
CREATE TEMP TABLE femi_bewaji_archive(value jsonb) ON COMMIT DROP;
INSERT INTO femi_bewaji_archive VALUES (:'review_packet'::jsonb);
DO $$
DECLARE v jsonb; valid_source_count int; extractable_count int;
BEGIN
 SELECT value INTO STRICT v FROM femi_bewaji_archive;
 IF current_database()<>'fixture' OR v->>'checkedDayUtc' IS DISTINCT FROM CURRENT_DATE::text
   OR v->'approved' IS DISTINCT FROM 'false'::jsonb OR v->'published' IS DISTINCT FROM 'false'::jsonb THEN
   RAISE EXCEPTION 'disposable same-day unapproved evidence only';
 END IF;
 SELECT count(*) INTO valid_source_count
 FROM jsonb_array_elements(v->'observations') AS x(item)
 WHERE x.item->>'httpStatus'='200' AND x.item->>'sourceUrl'=x.item->>'finalUrl'
 AND x.item->>'artifactByteSha256' ~ '^[0-9a-f]{64}$'
 AND (x.item->>'collectorTextSha256' ~ '^[0-9a-f]{64}$' OR (x.item->>'outcome'='hold' AND x.item->>'reason'='insufficient extracted content; do not infer official approval' AND x.item->'collectorTextSha256'='null'::jsonb))
 AND left(x.item->>'checkedAtUtc',10)=CURRENT_DATE::text;
 SELECT count(*) INTO extractable_count FROM jsonb_array_elements(v->'observations') AS x(item) WHERE x.item->>'collectorTextSha256' ~ '^[0-9a-f]{64}$';

 IF valid_source_count NOT BETWEEN 3 AND 4 OR extractable_count>valid_source_count
  OR v->>'deadlineDate' IS DISTINCT FROM '2027-01-08'
  OR v->'deadlineHour' IS DISTINCT FROM 'null'::jsonb OR v->'openingDay' IS DISTINCT FROM 'null'::jsonb
  OR v->'routeOpen' IS DISTINCT FROM 'true'::jsonb
  OR v->'firstYearEligible' IS DISTINCT FROM 'false'::jsonb
  OR v->>'fee' IS DISTINCT FROM 'free per Foundation application FAQ'
  OR v->>'applicantAccess' IS DISTINCT FROM 'anonymous first section, no form completion, no submission'
  OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='application' AND o->>'finalUrl'=v->>'applicationUrl')
 THEN RAISE EXCEPTION 'invalid archive, deadline, fee, or application evidence'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='provider' AND o->>'finalUrl'=v->>'officialUrl')
 THEN RAISE EXCEPTION 'missing provider receipt'; END IF;
 RAISE NOTICE 'PASS verified date-only, free first section, not eligible for first year, no approval';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('femi-bewaji-undergraduate-2027','live',jsonb_build_object('slug','femi-bewaji-undergraduate-2027','status','live','officialUrl',v->>'officialUrl','deadline','2027-01-08','intakeBatch','scholarship-v1:fixture-femi-bewaji','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'femi bewaji undergraduate scholarship','2027-01-08');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-femi-bewaji')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='femi-bewaji-undergraduate-2027')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='femi-bewaji-undergraduate-2027')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.femi_bewaji_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved Femi Bewaji candidate suppressed; clean rollback';
END; $$;
