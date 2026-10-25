-- 0060_launch_career_opportunities: career-linked opportunity kinds and the career requirement model on the cycle. Additive.
--
-- 1. The programme kind vocabulary learns two kinds: 'apprenticeship' and 'job'. Nothing else about M2 changes; the helper that derives a kind
--    from a collected record is re-declared with the same behaviour plus the new kinds (and the 'research_placement' alias).
-- 2. public.opportunity_career_requirements: one row per cycle, holding what the official source STATES about skills and hard requirements
--    (work authorization, location, languages, degree, experience, compensation). Every fact is {"state":"known","value":...} or
--    {"state":"unknown"}: the database refuses anything else, so a missing fact can never be stored as a default. It extends the cycle; it is
--    not a second opportunity table. It is filled from collected_opportunities.record->'career' by a trigger that can never block collection.
--
-- Server-only like the rest of the M2 graph: no client grants. RLS is on.
--
-- Rollback: drop trigger collected_opportunities_career_sync on public.collected_opportunities;
--           drop function private.sync_career_requirements(); drop table public.opportunity_career_requirements;
--           drop function private.launch_known_shape(jsonb); drop function private.launch_skills_ok(jsonb);
--           (the widened kind constraint and helper are backwards compatible: existing rows use the old kinds only)

alter table public.opportunity_programmes drop constraint if exists opportunity_programmes_kind;
alter table public.opportunity_programmes add constraint opportunity_programmes_kind check (kind = any (array[
  'scholarship','bursary','fellowship','grant','award','competition','internship',
  'graduate_programme','traineeship','apprenticeship','job','accelerator','research_opportunity','exchange',
  'training','conference','other'
]));

create or replace function private.opportunity_domain_kind(p_record jsonb)
returns text
language plpgsql
immutable
set search_path = pg_catalog
as $$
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
$$;
revoke all on function private.opportunity_domain_kind(jsonb) from public, anon, authenticated;

-- A Known field: exactly {"state":"unknown"} or {"state":"known","value":<non-null>}.
create or replace function private.launch_known_shape(v jsonb) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select v is not null
    and jsonb_typeof(v) = 'object'
    and (
      (v ->> 'state' = 'unknown' and not (v ? 'value') and (select count(*) from jsonb_object_keys(v)) = 1)
      or (v ->> 'state' = 'known' and v ? 'value' and jsonb_typeof(v -> 'value') <> 'null' and (select count(*) from jsonb_object_keys(v)) = 2)
    )
$$;
revoke all on function private.launch_known_shape(jsonb) from public, anon, authenticated;

-- CHECK constraints cannot hold subqueries, so the skills rule is an immutable function.
create or replace function private.launch_skills_ok(v jsonb) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select v ->> 'state' = 'unknown'
    or (
      jsonb_typeof(v -> 'value') = 'array'
      and not exists (
        select 1 from jsonb_array_elements(v -> 'value') s
        where jsonb_typeof(s) <> 'object'
           or s ->> 'strength' not in ('hard', 'preferred')
           or s ->> 'level' not in ('exposed', 'learning', 'practised', 'assessed', 'demonstrated', 'validated')
           or s ->> 'skill' !~ '^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$'
      )
    )
$$;
revoke all on function private.launch_skills_ok(jsonb) from public, anon, authenticated;

create table if not exists public.opportunity_career_requirements (
  cycle_id text primary key references public.opportunity_cycles (id) on update cascade on delete cascade,
  role_ids text[] not null default '{}' check (cardinality(role_ids) <= 20),
  skills jsonb not null default '{"state":"unknown"}'::jsonb,
  work_authorization jsonb not null default '{"state":"unknown"}'::jsonb,
  location jsonb not null default '{"state":"unknown"}'::jsonb,
  languages jsonb not null default '{"state":"unknown"}'::jsonb,
  degree jsonb not null default '{"state":"unknown"}'::jsonb,
  experience jsonb not null default '{"state":"unknown"}'::jsonb,
  compensation jsonb not null default '{"state":"unknown"}'::jsonb,
  stated_skills_text text check (stated_skills_text is null or char_length(stated_skills_text) <= 1000),
  -- fields of the source record that were malformed and therefore stored as unknown
  invalid_fields text[] not null default '{}',
  synced_at timestamptz not null default now(),
  constraint career_req_skills_shape check (private.launch_known_shape(skills)),
  constraint career_req_work_auth_shape check (private.launch_known_shape(work_authorization)),
  constraint career_req_location_shape check (private.launch_known_shape(location)),
  constraint career_req_languages_shape check (private.launch_known_shape(languages)),
  constraint career_req_degree_shape check (private.launch_known_shape(degree)),
  constraint career_req_experience_shape check (private.launch_known_shape(experience)),
  constraint career_req_compensation_shape check (private.launch_known_shape(compensation)),
  -- known skills must be an array of {skill, level, strength} with a real strength and level
  constraint career_req_skills_content check (private.launch_skills_ok(skills))
);

alter table public.opportunity_career_requirements enable row level security;
revoke all on public.opportunity_career_requirements from public, anon, authenticated;
grant select, insert, update, delete on public.opportunity_career_requirements to service_role;

-- Fills the table from collected_opportunities.record->'career'. Malformed fields become unknown and are listed in invalid_fields.
-- Never raises: like the M2 domain sync, it must not block collection or publication.
create or replace function private.sync_career_requirements() returns trigger
language plpgsql security definer set search_path = public, private, pg_catalog as $$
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
$$;
revoke all on function private.sync_career_requirements() from public, anon, authenticated;

drop trigger if exists collected_opportunities_career_sync on public.collected_opportunities;
create trigger collected_opportunities_career_sync
after insert or update of record, domain_cycle_id
on public.collected_opportunities
for each row execute function private.sync_career_requirements();
