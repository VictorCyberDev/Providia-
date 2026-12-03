\set ON_ERROR_STOP on
CREATE TEMP TABLE strike_archive(value jsonb) ON COMMIT DROP;
INSERT INTO strike_archive VALUES (:'review_packet'::jsonb);
DO $$
DECLARE v jsonb; valid_source_count int; extractable_count int;
BEGIN
 SELECT value INTO STRICT v FROM strike_archive;
 IF current_database()<>'fixture' OR v->>'checkedDayUtc' IS DISTINCT FROM CURRENT_DATE::text
   OR v->'approved'<>'false'::jsonb OR v->'published'<>'false'::jsonb THEN
   RAISE EXCEPTION 'disposable same-day unapproved evidence only';
 END IF;
 SELECT count(*) INTO valid_source_count
 FROM jsonb_array_elements(v->'observations') AS x(item)
 WHERE x.item->>'httpStatus'='200' AND x.item->>'sourceUrl'=x.item->>'finalUrl'
 AND x.item->>'artifactByteSha256' ~ '^[0-9a-f]{64}$'
 AND (x.item->>'collectorTextSha256' ~ '^[0-9a-f]{64}
 AND left(x.item->>'checkedAtUtc',10)=CURRENT_DATE::text;
 SELECT count(*) INTO extractable_count FROM jsonb_array_elements(v->'observations') AS x(item) WHERE x.item->>'collectorTextSha256' ~ '^[0-9a-f]{64}
  OR v->>'deadlineMountain' IS DISTINCT FROM '2026-12-31T23:59:00-07:00'
  OR (v->>'deadlineMountain')::timestamptz IS DISTINCT FROM '2027-01-01T06:59:00Z'::timestamptz
  OR v->'routeOpen' IS DISTINCT FROM 'true'::jsonb
  OR v->>'opensLocalDate' IS DISTINCT FROM '2026-10-01'
  OR v->>'feeEvidence' IS DISTINCT FROM 'not-stated'
  OR v->'independentRawArchived' IS DISTINCT FROM (valid_source_count=3)::text::jsonb
 THEN RAISE EXCEPTION 'invalid source receipts, current clock conversion, fee scope, or provenance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o
   WHERE o->>'id'='application' AND o->>'finalUrl'=v->>'applicationUrl')
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='provider' AND o->>'finalUrl'=v->>'officialUrl')
 THEN RAISE EXCEPTION 'missing provider or exact application receipt'; END IF;
 RAISE NOTICE 'PASS archive, exact Mountain/UTC cutoff, admitted fee uncertainty, no approval';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('strike-group-women-in-energy','live',jsonb_build_object('slug','strike-group-women-in-energy','status','live','officialUrl',v->>'officialUrl','deadline','2026-12-31','intakeBatch','scholarship-v1:fixture-strike','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'strike women in energy','2026-12-31');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-strike')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='strike-group-women-in-energy')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='strike-group-women-in-energy')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.strike_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved Strike candidate suppressed; clean rollback';
END; $$;
 OR (x.item->>'outcome'='hold' AND x.item->>'reason'='insufficient extracted content; do not infer official approval' AND x.item->'collectorTextSha256'='null'::jsonb))
 AND left(x.item->>'checkedAtUtc',10)=CURRENT_DATE::text;
 IF valid_source_count NOT BETWEEN 2 AND 3
  OR v->>'deadlineMountain' IS DISTINCT FROM '2026-12-31T23:59:00-07:00'
  OR (v->>'deadlineMountain')::timestamptz IS DISTINCT FROM '2027-01-01T06:59:00Z'::timestamptz
  OR v->'routeOpen' IS DISTINCT FROM 'true'::jsonb
  OR v->>'opensLocalDate' IS DISTINCT FROM '2026-10-01'
  OR v->>'feeEvidence' IS DISTINCT FROM 'not-stated'
  OR v->'independentRawArchived' IS DISTINCT FROM (valid_source_count=3)::text::jsonb
 THEN RAISE EXCEPTION 'invalid source receipts, current clock conversion, fee scope, or provenance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o
   WHERE o->>'id'='application' AND o->>'finalUrl'=v->>'applicationUrl')
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='provider' AND o->>'finalUrl'=v->>'officialUrl')
 THEN RAISE EXCEPTION 'missing provider or exact application receipt'; END IF;
 RAISE NOTICE 'PASS archive, exact Mountain/UTC cutoff, admitted fee uncertainty, no approval';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('strike-group-women-in-energy','live',jsonb_build_object('slug','strike-group-women-in-energy','status','live','officialUrl',v->>'officialUrl','deadline','2026-12-31','intakeBatch','scholarship-v1:fixture-strike','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'strike women in energy','2026-12-31');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-strike')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='strike-group-women-in-energy')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='strike-group-women-in-energy')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.strike_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved Strike candidate suppressed; clean rollback';
END; $$;
;
 IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v->'observations') AS x(item) WHERE x.item->>'id'='provider' AND x.item->>'outcome'='hold')
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') AS x(item) WHERE x.item->>'id'='application' AND x.item->>'outcome'='hold')
 OR valid_source_count NOT BETWEEN 2 AND 3 OR extractable_count<>(valid_source_count-2)
  OR v->>'deadlineMountain' IS DISTINCT FROM '2026-12-31T23:59:00-07:00'
  OR (v->>'deadlineMountain')::timestamptz IS DISTINCT FROM '2027-01-01T06:59:00Z'::timestamptz
  OR v->'routeOpen' IS DISTINCT FROM 'true'::jsonb
  OR v->>'opensLocalDate' IS DISTINCT FROM '2026-10-01'
  OR v->>'feeEvidence' IS DISTINCT FROM 'not-stated'
  OR v->'independentRawArchived' IS DISTINCT FROM (valid_source_count=3)::text::jsonb
 THEN RAISE EXCEPTION 'invalid source receipts, current clock conversion, fee scope, or provenance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o
   WHERE o->>'id'='application' AND o->>'finalUrl'=v->>'applicationUrl')
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='provider' AND o->>'finalUrl'=v->>'officialUrl')
 THEN RAISE EXCEPTION 'missing provider or exact application receipt'; END IF;
 RAISE NOTICE 'PASS archive, exact Mountain/UTC cutoff, admitted fee uncertainty, no approval';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('strike-group-women-in-energy','live',jsonb_build_object('slug','strike-group-women-in-energy','status','live','officialUrl',v->>'officialUrl','deadline','2026-12-31','intakeBatch','scholarship-v1:fixture-strike','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'strike women in energy','2026-12-31');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-strike')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='strike-group-women-in-energy')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='strike-group-women-in-energy')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.strike_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved Strike candidate suppressed; clean rollback';
END; $$;
 OR (x.item->>'outcome'='hold' AND x.item->>'reason'='insufficient extracted content; do not infer official approval' AND x.item->'collectorTextSha256'='null'::jsonb))
 AND left(x.item->>'checkedAtUtc',10)=CURRENT_DATE::text;
 IF valid_source_count NOT BETWEEN 2 AND 3
  OR v->>'deadlineMountain' IS DISTINCT FROM '2026-12-31T23:59:00-07:00'
  OR (v->>'deadlineMountain')::timestamptz IS DISTINCT FROM '2027-01-01T06:59:00Z'::timestamptz
  OR v->'routeOpen' IS DISTINCT FROM 'true'::jsonb
  OR v->>'opensLocalDate' IS DISTINCT FROM '2026-10-01'
  OR v->>'feeEvidence' IS DISTINCT FROM 'not-stated'
  OR v->'independentRawArchived' IS DISTINCT FROM (valid_source_count=3)::text::jsonb
 THEN RAISE EXCEPTION 'invalid source receipts, current clock conversion, fee scope, or provenance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o
   WHERE o->>'id'='application' AND o->>'finalUrl'=v->>'applicationUrl')
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'observations') o WHERE o->>'id'='provider' AND o->>'finalUrl'=v->>'officialUrl')
 THEN RAISE EXCEPTION 'missing provider or exact application receipt'; END IF;
 RAISE NOTICE 'PASS archive, exact Mountain/UTC cutoff, admitted fee uncertainty, no approval';
 BEGIN
   INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
   VALUES('strike-group-women-in-energy','live',jsonb_build_object('slug','strike-group-women-in-energy','status','live','officialUrl',v->>'officialUrl','deadline','2026-12-31','intakeBatch','scholarship-v1:fixture-strike','intakeRow','1'),
    private.scholarship_source_key_v1(v->>'officialUrl'),'strike women in energy','2026-12-31');
   RAISE EXCEPTION 'unapproved staged record escaped';
 EXCEPTION WHEN OTHERS THEN
   IF position('matching approved content' IN SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.scholarship_batch_revision_v1 WHERE batch_key='scholarship-v1:fixture-strike')
  OR EXISTS(SELECT 1 FROM private.scholarship_batch_publication_v1 WHERE slug='strike-group-women-in-energy')
 THEN RAISE EXCEPTION 'found unexpected approval or publication'; END IF;
END; $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='strike-group-women-in-energy')
    OR NOT EXISTS(SELECT 1 FROM public.collected_opportunities WHERE slug='parity-existing-unmanaged')
 THEN RAISE EXCEPTION 'unapproved candidate exposed or legacy catalogue suppressed'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
DO $$
BEGIN
 IF to_regclass('pg_temp.strike_archive') IS NOT NULL
  OR to_regclass('private.scholarship_batch_revision_v1') IS NOT NULL
  OR (SELECT count(*) FROM public.collected_opportunities)<>1
 THEN RAISE EXCEPTION 'dirty disposable fixture'; END IF;
 RAISE NOTICE 'PASS unapproved Strike candidate suppressed; clean rollback';
END; $$;
