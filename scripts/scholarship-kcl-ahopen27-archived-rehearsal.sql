\set ON_ERROR_STOP on
CREATE TEMP TABLE kcl_ahopen27_archive(value jsonb) ON COMMIT DROP;
INSERT INTO kcl_ahopen27_archive VALUES (:'review_packet'::jsonb);
DO $$
DECLARE v jsonb; valid_source_count int; extractable_count int;
BEGIN
 SELECT value INTO STRICT v FROM kcl_ahopen27_archive;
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

 IF valid_source_count NOT BETWEEN 1 AND 3 OR extractable_count>valid_source_count
  OR v->>'deadlineLondon' IS DISTINCT FROM '2027-01-29T17:00:00+00:00'
  OR (v->>'deadlineLondon')::timestamptz IS DISTINCT FROM '2027-01-29T17:00:00Z'::timestamptz
  OR v->>'deadlineUtc' IS DISTINCT FROM '2027-01-29T17:00:00Z'
  OR v->'routeOpen' IS DISTINCT FROM 'true'::jsonb
  OR v->'proposedSupervisorSupportRequiredBeforeSubmission' IS DISTINCT FROM 'true'::jsonb
  OR v->'separatelyPublishedSupervisorCutoff' IS DISTINCT FROM 'null'::jsonb
  OR v->'fullyFundedCount' IS DISTINCT FROM '13'::jsonb OR v->'tuitionOnlyCount' IS DISTINCT FROM '4'::jsonb
  OR v->>'feeEvidence' IS DISTINCT FROM 'no separate scholarship fee stated; programme admissions fee not validated'
  OR v->>'applicationAccess' IS DISTINCT FROM 'login-required; no sign-in or application submission'
  OR v->'facultyNoticeRawArchived' IS DISTINCT FROM to_jsonb(EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='faculty' AND o->>'finalUrl'=v->>'facultyNoticeUrl'))
  OR v->'applicationLandingArchived' IS DISTINCT FROM to_jsonb(EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='application' AND o->>'finalUrl'=v->>'applicationUrl'))
 THEN RAISE EXCEPTION 'invalid source receipts, route, supervisor, deadline, funding breakdown, fee scope, or provenance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='provider' AND o->>'finalUrl'=v->>'officialUrl')
 THEN RAISE EXCEPTION 'missing provider receipt'; END IF;
 RAISE NOTICE 'PASS archive, candidate supervisor and GMT cutoff, distinct funding, admitted fee uncertainty, no approval';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('kcl-arts-humanities-ahopen27','live',jsonb_build_object('slug','kcl-arts-humanities-ahopen27','status','live','officialUrl',v->>'officialUrl','deadline','2027-01-29','intakeBatch','scholarship-v1:fixture-kcl-ahopen27','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'kcl arts humanities studentships ahopen27','2027-01-29');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-kcl-ahopen27')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='kcl-arts-humanities-ahopen27')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='kcl-arts-humanities-ahopen27')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.kcl_ahopen27_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved KCL AHOPEN27 candidate suppressed; clean rollback';
END; $$;
