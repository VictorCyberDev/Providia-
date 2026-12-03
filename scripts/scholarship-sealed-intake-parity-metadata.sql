\set ON_ERROR_STOP on
-- SELECT-only catalogue metadata mirror captured December 3 2026; no application data.
-- Run exclusively against the disposable fixture service with the repository M2/M3 already loaded.
DO $$ BEGIN
  IF current_database() <> 'fixture' OR NOT EXISTS (SELECT 1 FROM public.opportunity_cycles WHERE id='cycle:programme-one-2027')
  THEN RAISE EXCEPTION 'must be the isolated parity fixture'; END IF;
END; $$;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;

CREATE TABLE public.collected_opportunities (
  slug text NOT NULL,
  status text NOT NULL DEFAULT 'live'::text,
  record jsonb NOT NULL,
  official_key text NOT NULL,
  title_key text NOT NULL,
  deadline date,
  added_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  domain_cycle_id text,
  domain_synced_at timestamp with time zone,
  domain_sync_error text,
  CONSTRAINT collected_opportunities_domain_cycle_id_fkey FOREIGN KEY (domain_cycle_id) REFERENCES public.opportunity_cycles(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT collected_opportunities_pkey PRIMARY KEY (slug),
  CONSTRAINT collected_opportunities_status_check CHECK ((status = ANY (ARRAY['live'::text, 'expired'::text, 'rejected'::text])))
);
CREATE UNIQUE INDEX collected_opportunities_official ON public.collected_opportunities USING btree (official_key);
CREATE INDEX collected_opportunities_domain_cycle_idx ON public.collected_opportunities USING btree (domain_cycle_id) WHERE (domain_cycle_id IS NOT NULL);
ALTER TABLE public.collected_opportunities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anyone reads live collected listings" ON public.collected_opportunities AS PERMISSIVE FOR SELECT TO public USING (status = 'live'::text);
GRANT SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.collected_opportunities TO anon,authenticated,service_role;

CREATE TABLE private.scholarship_import_staging (
  batch_key text NOT NULL,
  row_no integer NOT NULL,
  region text NOT NULL,
  destination text NOT NULL,
  programme_title text NOT NULL,
  reported_deadline date,
  source_url text NOT NULL,
  evidence_note text,
  eligibility_note text,
  source_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  matched_existing jsonb NOT NULL DEFAULT '[]'::jsonb,
  import_record jsonb,
  review_status text NOT NULL DEFAULT 'research_hold'::text,
  review_reason text,
  approved_at timestamp with time zone,
  published_at timestamp with time zone,
  published_slug text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY(batch_key,row_no)
);
CREATE TABLE public.opportunity_career_requirements (
  cycle_id text NOT NULL,
  role_ids text[] NOT NULL DEFAULT '{}'::text[],
  skills jsonb NOT NULL DEFAULT '{"state": "unknown"}'::jsonb,
  work_authorization jsonb NOT NULL DEFAULT '{"state": "unknown"}'::jsonb,
  location jsonb NOT NULL DEFAULT '{"state": "unknown"}'::jsonb,
  languages jsonb NOT NULL DEFAULT '{"state": "unknown"}'::jsonb,
  degree jsonb NOT NULL DEFAULT '{"state": "unknown"}'::jsonb,
  experience jsonb NOT NULL DEFAULT '{"state": "unknown"}'::jsonb,
  compensation jsonb NOT NULL DEFAULT '{"state": "unknown"}'::jsonb,
  stated_skills_text text,
  invalid_fields text[] NOT NULL DEFAULT '{}'::text[],
  synced_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY(cycle_id),
  FOREIGN KEY(cycle_id) REFERENCES public.opportunity_cycles(id) ON DELETE CASCADE
);

CREATE OR REPLACE FUNCTION private.guard_20261120_scholarship_publication()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_stage private.scholarship_import_staging%ROWTYPE;
  v_row_no integer;
  v_strict boolean;
  v_opens date;
  v_deadline date;
  v_source_count integer;
BEGIN
  IF coalesce(new.record->>'intakeBatch','') <> '2026-11-20-sprint' OR new.status <> 'live' THEN
    RETURN new;
  END IF;
  IF coalesce(new.record->>'intakeRow','') !~ '^[0-9]{1,5}$' THEN
    RAISE EXCEPTION 'Scholarship import: missing or invalid intakeRow';
  END IF;
  v_row_no := (new.record->>'intakeRow')::integer;
  SELECT * INTO v_stage FROM private.scholarship_import_staging
  WHERE batch_key='2026-11-20-sprint' AND row_no=v_row_no FOR UPDATE;
  IF NOT FOUND OR v_stage.review_status <> 'ready_for_publication'
    OR v_stage.approved_at IS NULL OR v_stage.import_record IS NULL THEN
    RAISE EXCEPTION 'Scholarship import: intake row % not approved',v_row_no;
  END IF;
  IF new.slug <> (new.record->>'slug')
     OR new.record->>'officialUrl' <> v_stage.import_record->>'officialUrl'
     OR new.slug <> v_stage.import_record->>'slug'
     OR new.official_key <> v_stage.import_record->>'officialKey'
  THEN
    RAISE EXCEPTION 'Scholarship import: row % source or identity differs from approved payload', v_row_no;
  END IF;
  IF coalesce(new.record->>'type','') not in ('scholarship','fellowship','grant','research','graduate_program')
     OR new.record->>'officialUrl' NOT LIKE 'https://%'
     OR jsonb_typeof(new.record->'sources') <> 'array' THEN
    RAISE EXCEPTION 'Scholarship import: row % invalid opportunity type or official sources', v_row_no;
  END IF;
  v_source_count := jsonb_array_length(new.record->'sources');
  IF v_source_count < 2
    OR nullif(new.record->>'provider','') IS NULL
    OR nullif(new.record->>'summary','') IS NULL
    OR nullif(new.record->>'amountText','') IS NULL
    OR jsonb_typeof(new.record->'levels') <> 'array'
    OR jsonb_array_length(new.record->'levels') = 0
    OR jsonb_typeof(new.record->'eligibleCountries') IS NULL
  THEN
    RAISE EXCEPTION 'Scholarship import: row % missing required verified facts', v_row_no;
  END IF;
  v_opens := nullif(new.record->>'opens','')::date;
  v_deadline := nullif(new.record->>'deadline','')::date;
  IF v_deadline IS NULL OR v_deadline < CURRENT_DATE
     OR (v_opens IS NOT NULL AND v_opens > CURRENT_DATE)
     OR new.deadline IS DISTINCT FROM v_deadline THEN
    RAISE EXCEPTION 'Scholarship import: row % application not in confirmed open window', v_row_no;
  END IF;
  SELECT s.strict_verified INTO v_strict
  FROM public.opportunity_cycle_editorial_state s
  WHERE s.cycle_id = new.domain_cycle_id;
  IF v_strict IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Scholarship import: row % lacks M3 strict verification', v_row_no;
  END IF;
  RETURN new;
END;
$function$;

CREATE OR REPLACE FUNCTION private.opportunity_cycle_key(p_legacy_slug text, p_title text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v text := replace(replace(replace(lower(coalesce(p_legacy_slug, '') || ' ' || coalesce(p_title, '')), '–', '-'), '—', '-'), '/', '-');
  m text[];
begin
  select regexp_match(v, '(20[0-9]{2})-(20[0-9]{2}|[0-9]{2})(?:[^0-9]|$)') into m;
  if m is not null then
    return m[1] || '-' || case when length(m[2]) = 2 then left(m[1], 2) || m[2] else m[2] end;
  end if;
  select regexp_match(v, '(20[0-9]{2})(?:[^0-9]|$)') into m;
  if m is not null then return m[1]; end if;
  return 'one-off:' || coalesce(nullif(p_legacy_slug, ''), 'opportunity');
end;
$function$;

CREATE OR REPLACE FUNCTION private.opportunity_domain_kind(p_record jsonb)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
declare
  explicit text := lower(coalesce(p_record->'domain'->>'kind', ''));
  source_type text := lower(coalesce(p_record->>'type', ''));
  t text := lower(coalesce(p_record->>'title', '') || ' ' || coalesce(p_record->>'shortTitle', ''));
  kinds text[] := array['scholarship','bursary','fellowship','grant','award','competition','internship','graduate_programme','traineeship','apprenticeship','job','accelerator','research_opportunity','exchange','training','conference','other'];
begin
  if explicit = any (kinds) then
    return explicit;
  end if;
  if source_type = 'graduate_program' or source_type = 'graduate-programme' then return 'graduate_programme'; end if;
  if source_type = 'research' or source_type = 'research_placement' then return 'research_opportunity'; end if;
  if source_type = any (kinds) then return source_type; end if;
  if t ~ '(^|[^a-z0-9])bursar(y|ies)([^a-z0-9]|$)' then return 'bursary'; end if;
  if t ~ '(^|[^a-z0-9])fellow(ship)?s?([^a-z0-9]|$)' then return 'fellowship'; end if;
  if t ~ '(^|[^a-z0-9])intern(ship)?s?([^a-z0-9]|$)' then return 'internship'; end if;
  if t ~ '(^|[^a-z0-9])apprentice(ship)?s?([^a-z0-9]|$)' then return 'apprenticeship'; end if;
  if t ~ '(^|[^a-z0-9])trainee(ship)?s?([^a-z0-9]|$)' then return 'traineeship'; end if;
  if t ~ '(^|[^a-z0-9])accelerator([^a-z0-9]|$)' then return 'accelerator'; end if;
  if t ~ '(^|[^a-z0-9])(exchange|mobility)([^a-z0-9]|$)' then return 'exchange'; end if;
  if t ~ '(^|[^a-z0-9])conference([^a-z0-9]|$)' then return 'conference'; end if;
  if t ~ '(^|[^a-z0-9])(training|bootcamp|academy)([^a-z0-9]|$)' then return 'training'; end if;
  if t ~ '(^|[^a-z0-9])(prize|competition|challenge|contest|hackathon|olympiad)([^a-z0-9]|$)' then return 'competition'; end if;
  if t ~ '(^|[^a-z0-9])grants?([^a-z0-9]|$)' then return 'grant'; end if;
  if t ~ '(^|[^a-z0-9])awards?([^a-z0-9]|$)' and t !~ 'scholar' then return 'award'; end if;
  if t ~ '(^|[^a-z0-9])(scholarships?|studentships?)([^a-z0-9]|$)' or t ~ 'tuition waiver|financial aid' then return 'scholarship'; end if;
  if t ~ 'graduate (programme|program)' then return 'graduate_programme'; end if;
  if t ~ '(^|[^a-z0-9])research([^a-z0-9]|$)' then return 'research_opportunity'; end if;
  return 'other';
end;
$function$;

CREATE OR REPLACE FUNCTION private.opportunity_programme_name(p_title text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select coalesce(nullif(trim(regexp_replace(
    regexp_replace(
      coalesce(p_title, ''),
      '[[:space:]]+(?:class|cohort|intake)(?:[[:space:]]+of)?[[:space:]]+20[0-9]{2}[[:space:]]*$',
      '',
      'i'
    ),
    '[[:space:]]+20[0-9]{2}(?:[[:space:]]*[-/–—][[:space:]]*(?:20)?[0-9]{2})?[[:space:]]*$',
    '',
    'i'
  )), ''), coalesce(p_title, 'Opportunity'));
$function$;

CREATE OR REPLACE FUNCTION private.opportunity_programme_slug(p_legacy_slug text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select coalesce(nullif(trim(both '-' from regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(coalesce(p_legacy_slug, '')), '-(?:class|cohort|intake)-of-20[0-9]{2}$', '', 'i'),
        '-(?:class|cohort|intake)-20[0-9]{2}$', '', 'i'
      ),
      '-20[0-9]{2}-(?:20)?[0-9]{2}$', '', 'i'
    ),
    '-20[0-9]{2}$', '', 'i'
  )), ''), lower(coalesce(p_legacy_slug, 'opportunity')));
$function$;

CREATE OR REPLACE FUNCTION private.opportunity_slugify(p_value text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  select trim(both '-' from regexp_replace(
    regexp_replace(lower(extensions.unaccent(coalesce(p_value, ''))), '[^a-z0-9]+', '-', 'g'),
    '-+', '-', 'g'
  ));
$function$;

CREATE OR REPLACE FUNCTION private.sync_career_requirements()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_catalog'
AS $function$
declare
  c jsonb := new.record -> 'career';
  unknown constant jsonb := '{"state":"unknown"}';
  bad text[] := '{}';
  f text;
  v jsonb;
  vals jsonb := '{}';
  roles text[] := '{}';
begin
  begin
    if new.domain_cycle_id is null then
      return new;
    end if;
    if c is null or jsonb_typeof(c) <> 'object' then
      delete from public.opportunity_career_requirements where cycle_id = new.domain_cycle_id;
      return new;
    end if;
    foreach f in array array['skills', 'workAuthorization', 'location', 'languages', 'degree', 'experience', 'compensation'] loop
      v := c -> f;
      if v is null then
        vals := vals || jsonb_build_object(f, unknown);
      elsif private.launch_known_shape(v) then
        vals := vals || jsonb_build_object(f, v);
      else
        vals := vals || jsonb_build_object(f, unknown);
        bad := array_append(bad, f);
      end if;
    end loop;
    if jsonb_typeof(c -> 'roleIds') = 'array' then
      select coalesce(array_agg(x), '{}') into roles from jsonb_array_elements_text(c -> 'roleIds') x where x ~ '^[a-z0-9]+(-[a-z0-9]+)*$';
    end if;
    begin
      insert into public.opportunity_career_requirements as r (cycle_id, role_ids, skills, work_authorization, location, languages, degree, experience, compensation, stated_skills_text, invalid_fields, synced_at)
      values (new.domain_cycle_id, roles, vals -> 'skills', vals -> 'workAuthorization', vals -> 'location', vals -> 'languages', vals -> 'degree', vals -> 'experience', vals -> 'compensation',
              left(nullif(c ->> 'statedSkillsText', ''), 1000), bad, now())
      on conflict (cycle_id) do update set role_ids = excluded.role_ids, skills = excluded.skills, work_authorization = excluded.work_authorization,
        location = excluded.location, languages = excluded.languages, degree = excluded.degree, experience = excluded.experience,
        compensation = excluded.compensation, stated_skills_text = excluded.stated_skills_text, invalid_fields = excluded.invalid_fields, synced_at = now();
    exception when check_violation then
      -- skills content failed the stricter check: keep everything else, store skills as unknown and say so
      insert into public.opportunity_career_requirements as r (cycle_id, role_ids, skills, work_authorization, location, languages, degree, experience, compensation, stated_skills_text, invalid_fields, synced_at)
      values (new.domain_cycle_id, roles, unknown, vals -> 'workAuthorization', vals -> 'location', vals -> 'languages', vals -> 'degree', vals -> 'experience', vals -> 'compensation',
              left(nullif(c ->> 'statedSkillsText', ''), 1000), array_append(bad, 'skills'), now())
      on conflict (cycle_id) do update set role_ids = excluded.role_ids, skills = excluded.skills, work_authorization = excluded.work_authorization,
        location = excluded.location, languages = excluded.languages, degree = excluded.degree, experience = excluded.experience,
        compensation = excluded.compensation, stated_skills_text = excluded.stated_skills_text, invalid_fields = excluded.invalid_fields, synced_at = now();
    end;
  exception when others then
    null;
  end;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.launch_known_shape(v jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select v is not null
    and jsonb_typeof(v) = 'object'
    and (
      (v ->> 'state' = 'unknown' and not (v ? 'value') and (select count(*) from jsonb_object_keys(v)) = 1)
      or (v ->> 'state' = 'known' and v ? 'value' and jsonb_typeof(v -> 'value') <> 'null' and (select count(*) from jsonb_object_keys(v)) = 2)
    )
$function$;

CREATE OR REPLACE FUNCTION private.m3_protect_cycle_verification_projection()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_editorial_state text;
  v_strict_verified boolean;
begin
  select s.editorial_state, s.strict_verified
    into v_editorial_state, v_strict_verified
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = new.id;

  if not found then
    return new;
  end if;

  if v_strict_verified then
    new.verification_state := 'verified';
    new.change_state := 'unchanged';
  elsif v_editorial_state = 'reverify_required' then
    new.verification_state := 'needs_review';
    new.change_state := 'review_required';
  elsif v_editorial_state = 'source_unavailable' then
    new.verification_state := 'source_unavailable';
  elsif v_editorial_state = 'invalid' then
    new.verification_state := 'invalid';
  elsif v_editorial_state = 'scam' then
    new.verification_state := 'scam';
  elsif new.verification_state = 'verified' then
    raise exception 'M3 strict verification gate required before setting verification_state=verified';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.m3_record_fact_evidence(p_cycle_id text, p_fact_key text, p_fact_value jsonb, p_source_id bigint, p_snapshot_id bigint, p_evidence_status text DEFAULT 'supported'::text, p_review_state text DEFAULT 'unreviewed'::text, p_actor_ref text DEFAULT NULL::text, p_reason text DEFAULT NULL::text, p_correction_of_id bigint DEFAULT NULL::bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_state text;
  v_event_id bigint;
  v_evidence_id bigint;
  v_strict boolean;
  v_verified_fact_keys text[];
  v_basis_changed boolean := false;
  v_conflict_on_verified_fact boolean := false;
begin
  if p_review_state not in ('unreviewed','reviewed','verified','reverify_required','rejected') then
    raise exception 'Unsupported evidence review state %', p_review_state;
  end if;
  if p_evidence_status not in ('supported','conflicting','superseded','withdrawn','unresolved') then
    raise exception 'Unsupported evidence status %', p_evidence_status;
  end if;
  if p_review_state = 'verified' and p_evidence_status <> 'supported' then
    raise exception 'Verified fact evidence must be supported';
  end if;
  if p_review_state <> 'unreviewed' and nullif(pg_catalog.btrim(p_actor_ref), '') is null then
    raise exception 'Reviewed fact evidence requires an editorial actor reference';
  end if;

  select s.editorial_state, s.strict_verified, s.verified_fact_keys
    into v_state, v_strict, v_verified_fact_keys
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = p_cycle_id
  for update;

  if v_state is null then
    raise exception 'Missing M3 editorial state for cycle %', p_cycle_id;
  end if;

  if p_review_state <> 'unreviewed' then
    insert into public.opportunity_editorial_events(
      cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason, evidence_refs
    ) values (
      p_cycle_id,
      v_state,
      v_state,
      case when p_correction_of_id is null then 'review' else 'correction' end,
      'editorial',
      p_actor_ref,
      p_reason,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'fact_key', p_fact_key,
        'source_id', p_source_id,
        'snapshot_id', p_snapshot_id,
        'correction_of_id', p_correction_of_id
      ))
    ) returning id into v_event_id;
  end if;

  insert into public.opportunity_fact_evidence(
    cycle_id, fact_key, fact_value, fact_hash, source_id, snapshot_id,
    evidence_status, review_state, verified_at, correction_of_id, editorial_event_id
  ) values (
    p_cycle_id,
    p_fact_key,
    p_fact_value,
    private.m3_fact_hash(p_fact_value),
    p_source_id,
    p_snapshot_id,
    p_evidence_status,
    p_review_state,
    case when p_review_state = 'verified' then pg_catalog.now() else null end,
    p_correction_of_id,
    v_event_id
  ) returning id into v_evidence_id;

  if v_strict then
    v_basis_changed := p_correction_of_id is not null
      and private.m3_latest_verification_uses_evidence(p_cycle_id, p_correction_of_id);

    v_conflict_on_verified_fact := p_fact_key = any(coalesce(v_verified_fact_keys, '{}'::text[]))
      and p_evidence_status in ('conflicting','withdrawn','unresolved')
      and p_review_state <> 'rejected';

    if v_basis_changed or v_conflict_on_verified_fact then
      perform private.m3_transition_cycle(
        p_cycle_id,
        'reverify_required',
        'system',
        null,
        case
          when v_basis_changed then 'Verification-basis evidence was corrected: evidence_id=' || p_correction_of_id::text
          else 'New unresolved evidence affects a verified fact: ' || p_fact_key
        end
      );
    end if;
  end if;

  return v_evidence_id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.m3_update_source_health(p_source_id bigint, p_status text, p_checked_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_available_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_old_status text;
  v_cycle_id text;
  v_checked_at timestamptz := coalesce(p_checked_at, pg_catalog.now());
begin
  if p_status not in ('active','unavailable','redirected','retired') then
    raise exception 'Unsupported source status %', p_status;
  end if;

  select s.status into v_old_status
  from public.opportunity_sources s
  where s.id = p_source_id
  for update;
  if v_old_status is null then
    raise exception 'Unknown source %', p_source_id;
  end if;

  update public.opportunity_sources
  set status = p_status,
      last_checked_at = v_checked_at,
      last_available_at = case
        when p_status = 'active' then coalesce(p_available_at, v_checked_at)
        else last_available_at
      end,
      updated_at = pg_catalog.now()
  where id = p_source_id;

  if v_old_status = 'active' and p_status <> 'active' then
    for v_cycle_id in
      select distinct st.cycle_id
      from public.opportunity_cycle_editorial_state st
      join lateral (
        select ev.evidence_refs
        from public.opportunity_editorial_events ev
        where ev.cycle_id = st.cycle_id
          and ev.event_type = 'verification'
          and ev.to_state = 'verified'
        order by ev.created_at desc, ev.id desc
        limit 1
      ) latest on true
      cross join lateral pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(latest.evidence_refs) = 'array' then latest.evidence_refs else '[]'::jsonb end
      ) ref
      join public.opportunity_fact_evidence e
        on e.id = case
          when (ref->>'evidence_id') ~ '^[0-9]+$' then (ref->>'evidence_id')::bigint
          else null
        end
      where st.strict_verified
        and e.source_id = p_source_id
    loop
      perform private.m3_transition_cycle(
        v_cycle_id,
        'source_unavailable',
        'system',
        null,
        'A source used by the latest strict verification is no longer active (' || p_status || '): source_id=' || p_source_id::text
      );
    end loop;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION private.m3_verify_cycle(p_cycle_id text, p_required_facts text[], p_actor_ref text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_state text;
  v_fact text;
  v_minimum_facts text[];
  v_missing_facts text[];
  v_latest_change_at timestamptz;
  v_latest_after_snapshot_id bigint;
  v_evidence_id bigint;
  v_evidence_refs jsonb := '[]'::jsonb;
  v_verification_event_id bigint;
begin
  if p_required_facts is null or pg_catalog.array_length(p_required_facts, 1) is null then
    raise exception 'Strict verification requires explicit consequential facts';
  end if;
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null then
    raise exception 'Strict verification requires an editorial actor reference';
  end if;

  select private.m3_minimum_required_facts(p_cycle_id) into v_minimum_facts;
  if v_minimum_facts is null then
    raise exception 'Unknown opportunity cycle %', p_cycle_id;
  end if;

  select pg_catalog.array_agg(f.fact order by f.fact)
    into v_missing_facts
  from pg_catalog.unnest(v_minimum_facts) as f(fact)
  where not (f.fact = any(p_required_facts));
  if v_missing_facts is not null then
    raise exception 'Strict verification fact set is incomplete; missing %', pg_catalog.array_to_string(v_missing_facts, ',');
  end if;

  select s.editorial_state into v_state
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = p_cycle_id
  for update;
  if v_state not in ('editorial_review','reverify_required') then
    raise exception 'Cycle % must be in editorial review before verification (current %)', p_cycle_id, v_state;
  end if;

  foreach v_fact in array p_required_facts loop
    if exists (
      select 1
      from public.opportunity_fact_evidence e
      where e.cycle_id = p_cycle_id
        and e.fact_key = v_fact
        and e.evidence_status in ('conflicting','withdrawn','unresolved')
        and not exists (
          select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id
        )
    ) then
      raise exception 'Unresolved evidence conflict for %', v_fact;
    end if;

    v_latest_change_at := null;
    v_latest_after_snapshot_id := null;
    select c.detected_at, c.after_snapshot_id
      into v_latest_change_at, v_latest_after_snapshot_id
    from public.opportunity_change_events c
    where c.cycle_id = p_cycle_id
      and c.fact_key = v_fact
      and c.materiality in ('material','critical')
    order by c.detected_at desc, c.id desc
    limit 1;

    v_evidence_id := null;
    select e.id into v_evidence_id
    from public.opportunity_fact_evidence e
    join public.opportunity_sources s on s.id = e.source_id
    join public.opportunity_source_snapshots snap on snap.id = e.snapshot_id
    where e.cycle_id = p_cycle_id
      and e.fact_key = v_fact
      and e.evidence_status = 'supported'
      and e.review_state = 'verified'
      and e.verified_at is not null
      and s.tier <= 2
      and s.status = 'active'
      and snap.available
      and not exists (
        select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id
      )
      and (
        v_latest_change_at is null
        or snap.id = v_latest_after_snapshot_id
        or snap.fetched_at >= v_latest_change_at
      )
    order by snap.fetched_at desc, e.id desc
    limit 1;

    if v_evidence_id is null then
      if v_latest_change_at is null then
        raise exception 'Missing reviewed official evidence snapshot for %', v_fact;
      else
        raise exception 'Missing post-change reviewed official evidence snapshot for %', v_fact;
      end if;
    end if;

    v_evidence_refs := v_evidence_refs || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('fact_key', v_fact, 'evidence_id', v_evidence_id)
    );
  end loop;

  insert into public.opportunity_editorial_events(
    cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason, evidence_refs
  ) values (
    p_cycle_id, v_state, 'verified', 'verification', 'editorial', p_actor_ref, p_reason, v_evidence_refs
  ) returning id into v_verification_event_id;

  insert into public.opportunity_change_reviews(
    change_event_id, cycle_id, review_state, actor_type, actor_ref, reason, editorial_event_id
  )
  select
    c.id,
    c.cycle_id,
    'resolved',
    'editorial',
    p_actor_ref,
    coalesce(p_reason, 'Resolved by strict cycle re-verification'),
    v_verification_event_id
  from public.opportunity_change_events c
  where c.cycle_id = p_cycle_id
    and c.fact_key = any(p_required_facts)
    and c.materiality in ('material','critical')
    and not exists (
      select 1
      from public.opportunity_change_reviews r
      where r.change_event_id = c.id and r.review_state = 'resolved'
    );

  update public.opportunity_cycle_editorial_state
  set editorial_state = 'verified',
      strict_verified = true,
      evidence_density = 1,
      verified_fact_keys = (
        select pg_catalog.array_agg(distinct f.fact order by f.fact)
        from pg_catalog.unnest(p_required_facts) as f(fact)
      ),
      verified_at = pg_catalog.now(),
      last_reviewed_at = pg_catalog.now(),
      reverify_reason = null,
      updated_at = pg_catalog.now()
  where cycle_id = p_cycle_id;

  update public.opportunity_cycles
  set verification_state = 'verified', change_state = 'unchanged', updated_at = pg_catalog.now()
  where id = p_cycle_id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.m3_minimum_required_facts(p_cycle_id text)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_opens_on date;
  v_application_url text;
  v_facts text[];
begin
  select c.opens_on, c.application_url
    into v_opens_on, v_application_url
  from public.opportunity_cycles c
  where c.id = p_cycle_id;

  if not found then
    return null;
  end if;

  select pg_catalog.array_agg(distinct q.fact order by q.fact)
    into v_facts
  from (
    values
      ('status'::text),
      ('deadline'::text),
      ('funding'::text),
      ('eligibility'::text),
      ('requirements'::text),
      ('official_url'::text)
    union all
    select 'opens_on'::text where v_opens_on is not null
    union all
    select 'application_url'::text where nullif(pg_catalog.btrim(v_application_url), '') is not null
    union all
    select e.fact_key
    from public.opportunity_fact_evidence e
    where e.cycle_id = p_cycle_id
      and e.fact_key = any(array[
        'status','opens_on','deadline','funding','eligibility','requirements',
        'language_requirements','application_url','official_url'
      ])
      and not exists (
        select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id
      )
  ) as q(fact);

  return v_facts;
end;
$function$;

CREATE OR REPLACE FUNCTION public.m3_observe_source(p_cycle_id text, p_url text, p_normalized_url text, p_content_hash text, p_http_status integer, p_available boolean, p_structured jsonb DEFAULT '{}'::jsonb, p_extractor_version text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_source_id bigint;
  v_prev_hash text;
  v_snapshot_id bigint;
  v_recent_unavailable integer;
  v_now timestamptz := pg_catalog.now();
begin
  if p_url !~* '^https?://' or p_normalized_url !~* '^https?://' then
    raise exception 'Source URL must be http(s)';
  end if;
  if p_content_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'content hash must be sha256 hex';
  end if;
  perform 1 from public.opportunity_cycles where id = p_cycle_id;
  if not found then
    raise exception 'Unknown cycle %', p_cycle_id;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_cycle_id || '|' || p_normalized_url, 0));

  select id into v_source_id from public.opportunity_sources
   where cycle_id = p_cycle_id and normalized_url = p_normalized_url;
  if v_source_id is null then
    insert into public.opportunity_sources (cycle_id, url, normalized_url, source_type, tier, is_official)
    values (p_cycle_id, p_url, p_normalized_url, 'official_owner', 1, true)
    returning id into v_source_id;
  end if;

  select content_hash into v_prev_hash from public.opportunity_source_snapshots
   where source_id = v_source_id and available order by fetched_at desc, id desc limit 1;

  insert into public.opportunity_source_snapshots (source_id, content_hash, fetched_at, http_status, available, extractor_version, structured_payload)
  values (v_source_id, p_content_hash, v_now, p_http_status, p_available, p_extractor_version, coalesce(p_structured, '{}'::jsonb))
  returning id into v_snapshot_id;

  if p_available then
    perform private.m3_update_source_health(v_source_id, 'active', v_now, v_now);
  else
    select count(*) into v_recent_unavailable from (
      select available from public.opportunity_source_snapshots where source_id = v_source_id order by fetched_at desc, id desc limit 3
    ) last3 where not available;
    if v_recent_unavailable >= 3 then
      perform private.m3_update_source_health(v_source_id, 'unavailable', v_now, null);
    else
      update public.opportunity_sources set last_checked_at = v_now, updated_at = v_now where id = v_source_id;
    end if;
  end if;

  return jsonb_build_object(
    'sourceId', v_source_id,
    'snapshotId', v_snapshot_id,
    'changed', p_available and v_prev_hash is not null and v_prev_hash <> p_content_hash
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.m3_transition_cycle(p_cycle_id text, p_to_state text, p_actor_type text, p_actor_ref text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_from text;
  v_strict boolean;
begin
  select s.editorial_state, s.strict_verified into v_from, v_strict
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = p_cycle_id
  for update;

  if v_from is null then
    raise exception 'Missing M3 editorial state for cycle %', p_cycle_id;
  end if;
  if p_to_state = 'verified' then
    raise exception 'Use private.m3_verify_cycle for strict verification';
  end if;
  if p_to_state = 'published' and not v_strict then
    raise exception 'Publication transition requires prior strict verification';
  end if;
  if not private.m3_editorial_transition_allowed(v_from, p_to_state) then
    raise exception 'Invalid M3 editorial transition % -> %', v_from, p_to_state;
  end if;

  update public.opportunity_cycle_editorial_state
  set editorial_state = p_to_state,
      strict_verified = case when p_to_state in ('published','monitored') then strict_verified else false end,
      reverify_reason = case when p_to_state = 'reverify_required' then coalesce(p_reason, reverify_reason) else reverify_reason end,
      last_reviewed_at = case when p_actor_type = 'editorial' then pg_catalog.now() else last_reviewed_at end,
      updated_at = pg_catalog.now()
  where cycle_id = p_cycle_id;

  if p_to_state = 'reverify_required' then
    update public.opportunity_cycles
    set verification_state = 'needs_review', change_state = 'review_required', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif p_to_state = 'source_unavailable' then
    update public.opportunity_cycles
    set verification_state = 'source_unavailable', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif p_to_state = 'invalid' then
    update public.opportunity_cycles
    set verification_state = 'invalid', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif p_to_state = 'scam' then
    update public.opportunity_cycles
    set verification_state = 'scam', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif p_to_state in ('closed','withdrawn') then
    update public.opportunity_cycles
    set verification_state = 'unverified', change_state = 'unchanged', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif v_from = 'source_unavailable' and p_to_state in ('source_captured','editorial_review') then
    update public.opportunity_cycles
    set verification_state = 'unverified', change_state = 'unknown', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  end if;

  insert into public.opportunity_editorial_events(cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason)
  values (p_cycle_id, v_from, p_to_state, 'transition', p_actor_type, p_actor_ref, p_reason);
end;
$function$;

CREATE OR REPLACE FUNCTION private.sync_collected_opportunity_domain()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions'
AS $function$
declare
  v_provider_name text;
  v_provider_slug text;
  v_provider_host_slug text;
  v_provider_id text;
  v_programme_slug text;
  v_programme_id text;
  v_cycle_key text;
  v_cycle_id text;
  v_kind text;
  v_title text;
  v_programme_name text;
  v_host text;
  v_levels text[];
  v_fields text[];
  v_destinations text[];
  v_existing_domain jsonb;
begin
  begin
    v_existing_domain := case
      when jsonb_typeof(new.record->'domain') = 'object' then new.record->'domain'
      else '{}'::jsonb
    end;

    v_title := coalesce(nullif(trim(new.record->>'title'), ''), new.slug);
    v_provider_name := coalesce(nullif(trim(new.record->>'provider'), ''), 'Unknown provider');
    v_provider_host_slug := private.opportunity_slugify(
      substring(coalesce(new.record->>'officialUrl', '') from '^https?://(?:www\.)?([^/]+)')
    );
    v_provider_slug := coalesce(
      nullif(private.opportunity_slugify(v_existing_domain->>'providerSlug'), ''),
      nullif(private.opportunity_slugify(v_provider_name), ''),
      nullif(v_provider_host_slug, ''),
      'unknown-provider'
    );
    v_provider_id := coalesce(nullif(v_existing_domain->>'providerId', ''), 'provider:' || v_provider_slug);
    v_programme_slug := coalesce(
      nullif(private.opportunity_slugify(v_existing_domain->>'programmeSlug'), ''),
      private.opportunity_programme_slug(new.slug)
    );
    v_programme_id := coalesce(
      nullif(v_existing_domain->>'programmeId', ''),
      'programme:' || v_provider_slug || ':' || v_programme_slug
    );
    v_cycle_key := coalesce(
      nullif(v_existing_domain->>'cycleKey', ''),
      private.opportunity_cycle_key(new.slug, v_title)
    );
    v_cycle_id := coalesce(nullif(v_existing_domain->>'cycleId', ''), 'cycle:' || new.slug);
    v_kind := coalesce(
      nullif(v_existing_domain->>'kind', ''),
      private.opportunity_domain_kind(new.record)
    );
    v_programme_name := private.opportunity_programme_name(v_title);
    v_host := upper(coalesce(nullif(new.record->>'hostCountry', ''), 'XX'));

    select coalesce(array_agg(value), '{}') into v_levels
      from jsonb_array_elements_text(coalesce(new.record->'levels', '[]'::jsonb));
    select coalesce(array_agg(value), '{}') into v_fields
      from jsonb_array_elements_text(coalesce(new.record->'fields', '[]'::jsonb));
    select coalesce(array_agg(value), '{}') into v_destinations
      from jsonb_array_elements_text(
        case when jsonb_typeof(new.record->'destinations') = 'array'
          then new.record->'destinations'
          else '[]'::jsonb
        end
      );

    insert into public.opportunity_providers(id, slug, name, website_url)
    values (v_provider_id, v_provider_slug, v_provider_name, null)
    on conflict (id) do update set
      name = excluded.name,
      updated_at = now();

    insert into public.opportunity_programmes(id, provider_id, slug, name, kind, status)
    values (v_programme_id, v_provider_id, v_programme_slug, v_programme_name, v_kind, 'active')
    on conflict (id) do update set
      name = excluded.name,
      kind = excluded.kind,
      status = 'active',
      updated_at = now();

    insert into public.opportunity_cycles(
      id, programme_id, cycle_key, legacy_slug, title, status, opens_on, deadline, host_country,
      levels, fields, destinations, funding, eligibility, requirements, official_url, application_url,
      source_url, verification_state, change_state, source_origin
    ) values (
      v_cycle_id,
      v_programme_id,
      v_cycle_key,
      new.slug,
      v_title,
      case new.status
        when 'live' then 'live'
        when 'expired' then 'expired'
        when 'rejected' then 'rejected'
        else 'archived'
      end,
      nullif(new.record->>'opens', '')::date,
      new.deadline,
      v_host,
      v_levels,
      v_fields,
      v_destinations,
      jsonb_build_object('type', new.record->'funding', 'amountText', new.record->'amountText'),
      jsonb_build_object(
        'countries', coalesce(new.record->'eligibleCountries', 'null'::jsonb),
        'note', new.record->'eligibilityNote',
        'minCgpa', coalesce(new.record->'minCgpa', 'null'::jsonb)
      ),
      coalesce(new.record->'requirements', '[]'::jsonb),
      new.record->>'officialUrl',
      new.record->>'applicationUrl',
      new.record->>'officialUrl',
      case when coalesce(new.record->>'lastVerified', '') <> ''
        then 'source_confirmed'
        else 'unverified'
      end,
      'unknown',
      'collector'
    )
    on conflict (id) do update set
      programme_id = excluded.programme_id,
      cycle_key = excluded.cycle_key,
      legacy_slug = excluded.legacy_slug,
      title = excluded.title,
      status = excluded.status,
      opens_on = excluded.opens_on,
      deadline = excluded.deadline,
      host_country = excluded.host_country,
      levels = excluded.levels,
      fields = excluded.fields,
      destinations = excluded.destinations,
      funding = excluded.funding,
      eligibility = excluded.eligibility,
      requirements = excluded.requirements,
      official_url = excluded.official_url,
      application_url = excluded.application_url,
      source_url = excluded.source_url,
      verification_state = excluded.verification_state,
      updated_at = now();

    new.record := jsonb_set(
      new.record,
      '{domain}',
      v_existing_domain || jsonb_build_object(
        'providerId', v_provider_id,
        'providerSlug', v_provider_slug,
        'programmeId', v_programme_id,
        'programmeSlug', v_programme_slug,
        'cycleId', v_cycle_id,
        'cycleKey', v_cycle_key,
        'kind', v_kind,
        'legacySlug', new.slug
      ),
      true
    );

    new.domain_cycle_id := v_cycle_id;
    new.domain_synced_at := now();
    new.domain_sync_error := null;
  exception when others then
    -- The shadow graph must never block the existing collector/publication path.
    new.domain_cycle_id := null;
    new.domain_synced_at := now();
    new.domain_sync_error := left(sqlstate || ': ' || sqlerrm, 1000);
  end;
  return new;
end;
$function$;

CREATE TRIGGER a_guard_20261120_scholarship_publication BEFORE INSERT OR UPDATE OF record, status, deadline ON public.collected_opportunities FOR EACH ROW EXECUTE FUNCTION private.guard_20261120_scholarship_publication();
CREATE TRIGGER collected_opportunities_career_sync AFTER INSERT OR UPDATE OF record, domain_cycle_id ON public.collected_opportunities FOR EACH ROW EXECUTE FUNCTION private.sync_career_requirements();
CREATE TRIGGER collected_opportunities_domain_sync BEFORE INSERT OR UPDATE OF slug, status, record, deadline ON public.collected_opportunities FOR EACH ROW EXECUTE FUNCTION private.sync_collected_opportunity_domain();
REVOKE ALL ON FUNCTION private.guard_20261120_scholarship_publication(),private.sync_collected_opportunity_domain(),private.sync_career_requirements() FROM public,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.m3_observe_source(text,text,text,text,integer,boolean,jsonb,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.m3_observe_source(text,text,text,text,integer,boolean,jsonb,text) TO service_role;

-- One deliberately fictitious preexisting unmanaged record proves the legacy path still stands.
INSERT INTO public.collected_opportunities(slug,status,record,official_key,title_key,deadline)
VALUES ('parity-existing-unmanaged','live','{"slug":"parity-existing-unmanaged","title":"Existing Fixture","provider":"Fixture Provider","officialUrl":"https://fixture.example.invalid/legacy","type":"scholarship","lastVerified":"2000-01-01"}',
        'fixture.example.invalid/legacy','existing fixture',CURRENT_DATE+5);
