\set ON_ERROR_STOP on
CREATE TEMP TABLE beedie_archive(value jsonb) ON COMMIT DROP;
INSERT INTO beedie_archive VALUES (:'review_packet'::jsonb);
DO $$
DECLARE v jsonb; valid_source_count int; extractable_count int;
BEGIN
 SELECT value INTO STRICT v FROM beedie_archive;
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
 IF valid_source_count NOT BETWEEN 2 AND 4 OR extractable_count>valid_source_count
  OR v->>'deadlinePacific' IS DISTINCT FROM '2026-12-14T13:00:00-07:00'
  OR (v->>'deadlinePacific')::timestamptz IS DISTINCT FROM '2026-12-14T20:00:00Z'::timestamptz
  OR v->>'deadlineUtc' IS DISTINCT FROM '2026-12-14T20:00:00Z'
  OR v->>'opensPacific' IS DISTINCT FROM '2026-11-02T13:00:00-07:00'
  OR v->'routeOpen' IS DISTINCT FROM 'true'::jsonb
  OR v->>'feeEvidence' IS DISTINCT FROM 'not-stated'
  OR v->>'applicationAccess' IS DISTINCT FROM 'login-required; no form submission'
  OR v->'independentRawArchived' IS DISTINCT FROM to_jsonb(EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='independent' AND o->>'finalUrl'=v->>'independentUrl'))
  OR v->'timeZoneRawArchived' IS DISTINCT FROM to_jsonb(EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='timezone' AND o->>'finalUrl'=v->>'timezoneEvidenceUrl'))
 THEN RAISE EXCEPTION 'invalid source receipts, corrected PCT/UTC conversion, fee scope, or provenance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o
   WHERE o->>'id'='application' AND o->>'finalUrl'=v->>'applicationUrl')
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='provider' AND o->>'finalUrl'=v->>'officialUrl')
 THEN RAISE EXCEPTION 'missing provider or exact application receipt'; END IF;
 RAISE NOTICE 'PASS archive, correct current PCT/UTC cutoff, admitted fee uncertainty, no approval';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('beedie-luminaries-shine','live',jsonb_build_object('slug','beedie-luminaries-shine','status','live','officialUrl',v->>'officialUrl','deadline','2026-12-14','intakeBatch','scholarship-v1:fixture-beedie','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'beedie luminaries shine','2026-12-14');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-beedie')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='beedie-luminaries-shine')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='beedie-luminaries-shine')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.beedie_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved Beedie candidate suppressed; clean rollback';
END; $$;
