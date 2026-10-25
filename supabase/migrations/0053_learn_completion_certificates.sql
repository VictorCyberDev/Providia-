-- 0053_learn_completion_certificates: course completion, truthful certificates, audited revocation (M14.6). Additive.
--
-- Completion is recomputed HERE from the stored tables (every lesson of the registered version passed, a graded assessment attempt
-- whose per-item correctness reaches the registered pass mark, and an accepted project when the version requires one). Application
-- code cannot forge a completion or a certificate: clients have no write access at all, and the issuing function re-verifies.
-- A certificate is bound to (user, course slug, course VERSION). Completing 1.0.0 never yields a certificate for 1.1.0.
--
-- Project acceptance is owned by the Mastery workstream. This database cannot see its tables yet, so the app passes the answer it read
-- through src/lib/learn/project-status.ts; the function records it on the completion row and requires it only when project_required.
--
-- Public verification (/verify/<id>) uses learn_lookup_certificate, which reveals the learner's name only when name_public is true.
--
-- Rollback: drop function public.learn_lookup_certificate(text); drop function public.learn_revoke_certificate(text,text,text);
--           drop function public.learn_set_certificate_consent(uuid,text,boolean); drop function public.learn_issue_certificate(uuid,text,text,text,boolean,jsonb,boolean);
--           drop function public.learn_complete_course(uuid,text,text,boolean); drop function public.learn_verify_completion(uuid,text,text,boolean);
--           drop function public.learn_mint_certificate_id(); drop table public.learn_certificate_revocations, public.learn_course_certificates, public.learn_course_completions;

-- Mints PVD-XXXX-XXXX-XXXX: 12 characters of a 32 symbol alphabet = 60 random bits from the database CSPRNG (gen_random_uuid).
-- Bytes 6 and 8 of a v4 uuid hold fixed version and variant bits, so they are skipped. Masking a byte with 31 is unbiased.
create or replace function public.learn_mint_certificate_id() returns text
language plpgsql volatile set search_path = pg_catalog, public as $$
declare alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; b bytea; idx integer[] := array[0,1,2,3,4,5,9,10,11,12,13,14]; out text := ''; i integer;
begin
  b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  for i in 1..12 loop
    out := out || substr(alphabet, (get_byte(b, idx[i]) & 31) + 1, 1);
    if i in (4, 8) then out := out || '-'; end if;
  end loop;
  return 'PVD-' || out;
end $$;
revoke all on function public.learn_mint_certificate_id() from public, anon, authenticated;
grant execute on function public.learn_mint_certificate_id() to service_role;

create table if not exists public.learn_course_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  version text not null,
  completed_at timestamptz not null default now(),
  assessment_attempt_id uuid not null references public.learn_assessment_attempts (id),
  assessment_score numeric(5,4) not null check (assessment_score between 0 and 1),
  project_accepted boolean not null default false,
  foreign key (slug, version) references public.learn_course_versions (slug, version),
  unique (user_id, slug, version)
);
create index if not exists learn_course_completions_attempt on public.learn_course_completions (assessment_attempt_id);
create index if not exists learn_course_completions_course on public.learn_course_completions (slug, version);

create table if not exists public.learn_course_certificates (
  id uuid primary key default gen_random_uuid(),
  certificate_id text not null unique check (certificate_id ~ '^PVD-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  version text not null,
  completion_id uuid not null unique references public.learn_course_completions (id) on delete cascade,
  learner_name text not null check (char_length(btrim(learner_name)) between 2 and 80),
  name_public boolean not null default false,
  course_title text not null,
  skills jsonb not null default '[]'::jsonb,
  completed_at timestamptz not null,
  issued_at timestamptz not null default now(),
  status text not null default 'valid' check (status in ('valid', 'revoked')),
  revoked_at timestamptz,
  foreign key (slug, version) references public.learn_course_versions (slug, version),
  unique (user_id, slug, version),
  constraint learn_cert_revoked_has_time check ((status = 'revoked') = (revoked_at is not null))
);
create index if not exists learn_course_certificates_course on public.learn_course_certificates (slug, version);

create table if not exists public.learn_certificate_revocations (
  id uuid primary key default gen_random_uuid(),
  certificate_uuid uuid not null references public.learn_course_certificates (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 10 and 1000),
  actor text not null check (char_length(btrim(actor)) between 3 and 200),
  revoked_at timestamptz not null default now()
);
create index if not exists learn_certificate_revocations_cert on public.learn_certificate_revocations (certificate_uuid);

alter table public.learn_course_completions enable row level security;
alter table public.learn_course_certificates enable row level security;
alter table public.learn_certificate_revocations enable row level security;
revoke all on public.learn_course_completions, public.learn_course_certificates, public.learn_certificate_revocations from public, anon, authenticated;
grant select on public.learn_course_completions, public.learn_course_certificates to authenticated, service_role;
grant select on public.learn_certificate_revocations to service_role;
drop policy if exists learn_course_completions_own_select on public.learn_course_completions;
create policy learn_course_completions_own_select on public.learn_course_completions for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists learn_course_certificates_own_select on public.learn_course_certificates;
create policy learn_course_certificates_own_select on public.learn_course_certificates for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.learn_revocation_append_only() returns trigger language plpgsql set search_path = pg_catalog as $$
begin raise exception 'certificate revocations are an append-only audit record'; end $$;
drop trigger if exists learn_revocation_no_update on public.learn_certificate_revocations;
create trigger learn_revocation_no_update before update on public.learn_certificate_revocations for each row execute function public.learn_revocation_append_only();

-- Only consent and the valid -> revoked transition may change on a certificate, and revocation needs an audit row.
create or replace function public.learn_cert_guard() returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if new.certificate_id <> old.certificate_id or new.user_id <> old.user_id or new.slug <> old.slug or new.version <> old.version or new.completion_id <> old.completion_id
     or new.learner_name <> old.learner_name or new.course_title <> old.course_title or new.skills <> old.skills or new.issued_at <> old.issued_at or new.completed_at <> old.completed_at then
    raise exception 'a certificate cannot be edited; revoke it and issue a new one';
  end if;
  if old.status = 'revoked' and new.status <> 'revoked' then raise exception 'a revoked certificate cannot be reinstated'; end if;
  if old.status = 'valid' and new.status = 'revoked' and not exists (select 1 from public.learn_certificate_revocations r where r.certificate_uuid = old.id) then raise exception 'revocation requires an audited reason'; end if;
  return new;
end $$;
drop trigger if exists learn_cert_no_edit on public.learn_course_certificates;
create trigger learn_cert_no_edit before update on public.learn_course_certificates for each row execute function public.learn_cert_guard();

-- Recomputes every completion requirement from the tables. Returns jsonb with complete, per-requirement booleans and the best attempt.
create or replace function public.learn_verify_completion(p_user uuid, p_slug text, p_version text, p_project_accepted boolean default false) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v public.learn_course_versions; lessons_ok boolean; best_id uuid; best_score numeric; assess_ok boolean; project_ok boolean;
begin
  select * into v from public.learn_course_versions where slug = p_slug and version = p_version;
  if not found then return jsonb_build_object('complete', false, 'known_version', false); end if;
  select not exists (
    select 1 from unnest(v.lesson_ids) lid
    where not exists (select 1 from public.learn_lesson_progress lp where lp.user_id = p_user and lp.slug = p_slug and lp.version = p_version and lp.lesson_id = lid and lp.passed and lp.best_score >= public.learn_lesson_threshold())
  ) into lessons_ok;
  select x.id, x.s into best_id, best_score from (
    select a.id, (count(*) filter (where an.correct))::numeric / count(*) as s, a.submitted_at
    from public.learn_assessment_attempts a join public.learn_assessment_answers an on an.attempt_id = a.id
    where a.user_id = p_user and a.slug = p_slug and a.version = p_version and a.status = 'graded'
    group by a.id, a.item_ids, a.submitted_at
    having count(*) = cardinality(a.item_ids) and count(*) = v.item_count
  ) x order by x.s desc, x.submitted_at asc limit 1;
  assess_ok := best_id is not null and best_score >= v.pass_mark;
  project_ok := (not v.project_required) or coalesce(p_project_accepted, false);
  return jsonb_build_object('complete', lessons_ok and assess_ok and project_ok, 'known_version', true, 'lessons_ok', lessons_ok, 'assessment_ok', assess_ok, 'project_ok', project_ok,
    'best_attempt_id', best_id, 'best_score', round(best_score, 4), 'project_required', v.project_required);
end $$;
revoke all on function public.learn_verify_completion(uuid,text,text,boolean) from public, anon, authenticated;
grant execute on function public.learn_verify_completion(uuid,text,text,boolean) to service_role;

-- Records completion when (and only when) learn_verify_completion says every requirement holds. Idempotent. Returns the verification.
create or replace function public.learn_complete_course(p_user uuid, p_slug text, p_version text, p_project_accepted boolean default false) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare st jsonb; cid uuid;
begin
  st := public.learn_verify_completion(p_user, p_slug, p_version, p_project_accepted);
  if (st ->> 'complete')::boolean is not true then return st; end if;
  insert into public.learn_course_completions (user_id, slug, version, assessment_attempt_id, assessment_score, project_accepted)
  values (p_user, p_slug, p_version, (st ->> 'best_attempt_id')::uuid, (st ->> 'best_score')::numeric, coalesce(p_project_accepted, false))
  on conflict (user_id, slug, version) do nothing returning id into cid;
  if cid is null then select id into cid from public.learn_course_completions where user_id = p_user and slug = p_slug and version = p_version; end if;
  return st || jsonb_build_object('completion_id', cid);
end $$;
revoke all on function public.learn_complete_course(uuid,text,text,boolean) from public, anon, authenticated;
grant execute on function public.learn_complete_course(uuid,text,text,boolean) to service_role;

-- Issues the certificate for (user, slug, version). Re-verifies completion itself, raises when it does not hold, and is idempotent:
-- a second call returns the existing certificate. p_skills: [{skill, basis: assessed|covered}], every skill must belong to the version.
create or replace function public.learn_issue_certificate(p_user uuid, p_slug text, p_version text, p_name text, p_name_public boolean, p_skills jsonb, p_project_accepted boolean default false) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v public.learn_course_versions; c public.learn_course_certificates; comp jsonb; cid uuid; new_id text; tries integer := 0; el jsonb;
begin
  select * into v from public.learn_course_versions where slug = p_slug and version = p_version;
  if not found then raise exception 'unknown course version %@%', p_slug, p_version; end if;
  select * into c from public.learn_course_certificates where user_id = p_user and slug = p_slug and version = p_version;
  if found then return jsonb_build_object('certificate_id', c.certificate_id, 'created', false, 'status', c.status); end if;
  comp := public.learn_complete_course(p_user, p_slug, p_version, p_project_accepted);
  if (comp ->> 'complete')::boolean is not true then raise exception 'not_complete: the completion requirements are not satisfied'; end if;
  cid := (comp ->> 'completion_id')::uuid;
  if p_name is null or char_length(btrim(p_name)) < 2 or char_length(btrim(p_name)) > 80 then raise exception 'a learner name of 2 to 80 characters is required'; end if;
  if p_skills is null or jsonb_typeof(p_skills) <> 'array' then raise exception 'skills must be an array'; end if;
  for el in select * from jsonb_array_elements(p_skills) loop
    if not ((el ->> 'skill') = any (v.skills)) or (el ->> 'basis') not in ('assessed', 'covered') then raise exception 'certificate skills must belong to the course version'; end if;
  end loop;
  loop
    tries := tries + 1;
    new_id := public.learn_mint_certificate_id();
    begin
      insert into public.learn_course_certificates (certificate_id, user_id, slug, version, completion_id, learner_name, name_public, course_title, skills, completed_at)
      values (new_id, p_user, p_slug, p_version, cid, btrim(p_name), coalesce(p_name_public, false), v.title, p_skills, (select completed_at from public.learn_course_completions where id = cid));
      exit;
    exception when unique_violation then
      if exists (select 1 from public.learn_course_certificates where user_id = p_user and slug = p_slug and version = p_version) then
        select * into c from public.learn_course_certificates where user_id = p_user and slug = p_slug and version = p_version;
        return jsonb_build_object('certificate_id', c.certificate_id, 'created', false, 'status', c.status);
      end if;
      if tries >= 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('certificate_id', new_id, 'created', true, 'status', 'valid');
end $$;
revoke all on function public.learn_issue_certificate(uuid,text,text,text,boolean,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.learn_issue_certificate(uuid,text,text,text,boolean,jsonb,boolean) to service_role;

-- The learner's consent to show their name on the public verification page.
create or replace function public.learn_set_certificate_consent(p_user uuid, p_certificate_id text, p_name_public boolean) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update public.learn_course_certificates set name_public = coalesce(p_name_public, false) where certificate_id = p_certificate_id and user_id = p_user;
  return found;
end $$;
revoke all on function public.learn_set_certificate_consent(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.learn_set_certificate_consent(uuid,text,boolean) to service_role;

-- Revocation always leaves an audit row with a reason and the acting account.
create or replace function public.learn_revoke_certificate(p_certificate_id text, p_reason text, p_actor text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
declare c public.learn_course_certificates;
begin
  select * into c from public.learn_course_certificates where certificate_id = p_certificate_id for update;
  if not found then raise exception 'certificate not found'; end if;
  if c.status = 'revoked' then raise exception 'already_revoked: this certificate is already revoked'; end if;
  insert into public.learn_certificate_revocations (certificate_uuid, reason, actor) values (c.id, p_reason, p_actor);
  update public.learn_course_certificates set status = 'revoked', revoked_at = now() where id = c.id;
  return true;
end $$;
revoke all on function public.learn_revoke_certificate(text,text,text) from public, anon, authenticated;
grant execute on function public.learn_revoke_certificate(text,text,text) to service_role;

-- What the public verification page may see. The name is returned only with consent; the revocation reason is never returned.
create or replace function public.learn_lookup_certificate(p_certificate_id text)
returns table (certificate_id text, status text, course_title text, course_slug text, course_version text, completed_at timestamptz, issued_at timestamptz, revoked_at timestamptz, learner_name text, name_public boolean, skills jsonb)
language sql stable security definer set search_path = pg_catalog, public as $$
  select c.certificate_id, c.status, c.course_title, c.slug, c.version, c.completed_at, c.issued_at, c.revoked_at, case when c.name_public then c.learner_name end, c.name_public, c.skills
  from public.learn_course_certificates c where c.certificate_id = p_certificate_id
$$;
revoke all on function public.learn_lookup_certificate(text) from public, anon, authenticated;
grant execute on function public.learn_lookup_certificate(text) to service_role;
