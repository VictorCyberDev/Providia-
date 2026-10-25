-- 0052_learn_assessments: server-scored course assessment attempts (M14.5, M14.6). Additive.
--
-- The answer key is NEVER stored in the database: it lives only in the versioned course file on the server. An attempt stores the
-- course version, the random seed that fixes the shuffled choice order, and the served item ids. Grading is done by the app server
-- (which holds the key) and written once through learn_grade_attempt. After that the attempt and its answers are immutable.
-- The database recomputes the score from the stored per-item correctness itself and compares it with the registered pass mark, so a
-- stray score column is never what decides a pass.
--
-- Rollback: drop function public.learn_grade_attempt(uuid,uuid,jsonb,jsonb); drop function public.learn_start_attempt(uuid,text,text,text,text[],integer);
--           drop table public.learn_assessment_answers, public.learn_assessment_attempts;

create table if not exists public.learn_assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  version text not null,
  seed text not null check (char_length(seed) between 16 and 64),
  item_ids text[] not null check (cardinality(item_ids) > 0),
  status text not null default 'open' check (status in ('open', 'graded', 'expired')),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  correct integer check (correct is null or correct >= 0),
  total integer check (total is null or total > 0),
  score numeric(5,4) check (score is null or (score >= 0 and score <= 1)),
  passed boolean,
  skill_scores jsonb,
  foreign key (slug, version) references public.learn_course_versions (slug, version),
  constraint learn_attempt_graded_complete check (
    (status = 'graded') = (submitted_at is not null and correct is not null and total is not null and score is not null and passed is not null)
  )
);
create index if not exists learn_assessment_attempts_user on public.learn_assessment_attempts (user_id, slug, version, started_at desc);
create index if not exists learn_assessment_attempts_course on public.learn_assessment_attempts (slug, version);

create table if not exists public.learn_assessment_answers (
  attempt_id uuid not null references public.learn_assessment_attempts (id) on delete cascade,
  item_id text not null,
  skill text not null check (skill ~ '^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$'),
  choice smallint check (choice is null or choice between 0 and 3),
  correct boolean not null,
  primary key (attempt_id, item_id)
);

alter table public.learn_assessment_attempts enable row level security;
alter table public.learn_assessment_answers enable row level security;
revoke all on public.learn_assessment_attempts, public.learn_assessment_answers from public, anon, authenticated;
grant select on public.learn_assessment_attempts, public.learn_assessment_answers to authenticated, service_role;
drop policy if exists learn_assessment_attempts_own_select on public.learn_assessment_attempts;
create policy learn_assessment_attempts_own_select on public.learn_assessment_attempts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists learn_assessment_answers_own_select on public.learn_assessment_answers;
create policy learn_assessment_answers_own_select on public.learn_assessment_answers for select to authenticated
  using (exists (select 1 from public.learn_assessment_attempts a where a.id = attempt_id and a.user_id = (select auth.uid())));

-- A graded or expired attempt cannot change. Answers cannot change at all, and can only be inserted while the attempt is open.
create or replace function public.learn_attempt_immutable() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if old.status in ('graded', 'expired') then raise exception 'a % assessment attempt is immutable', old.status; end if;
  if new.user_id <> old.user_id or new.slug <> old.slug or new.version <> old.version or new.seed <> old.seed or new.item_ids <> old.item_ids then raise exception 'attempt identity is immutable'; end if;
  return new;
end $$;
drop trigger if exists learn_attempt_no_update on public.learn_assessment_attempts;
create trigger learn_attempt_no_update before update on public.learn_assessment_attempts for each row execute function public.learn_attempt_immutable();

create or replace function public.learn_answer_guard() returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'UPDATE' then raise exception 'assessment answers are immutable'; end if;
  if (select status from public.learn_assessment_attempts where id = new.attempt_id) <> 'open' then raise exception 'answers can only be added to an open attempt'; end if;
  return new;
end $$;
drop trigger if exists learn_answer_insert_guard on public.learn_assessment_answers;
create trigger learn_answer_insert_guard before insert or update on public.learn_assessment_answers for each row execute function public.learn_answer_guard();

-- Starts an attempt, or returns the learner's open one (so a refresh never burns an attempt). Open attempts older than 6 hours expire.
-- At most p_max_per_day attempts may be started in any 24 hours per course version.
create or replace function public.learn_start_attempt(p_user uuid, p_slug text, p_version text, p_seed text, p_item_ids text[], p_max_per_day integer)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v public.learn_course_versions; a public.learn_assessment_attempts; n integer;
begin
  select * into v from public.learn_course_versions where slug = p_slug and version = p_version;
  if not found then raise exception 'unknown course version %@%', p_slug, p_version; end if;
  if cardinality(p_item_ids) <> v.item_count then raise exception 'attempt must serve all % assessment items', v.item_count; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':assessment:' || p_slug, 0));
  update public.learn_assessment_attempts set status = 'expired' where user_id = p_user and slug = p_slug and version = p_version and status = 'open' and started_at < now() - interval '6 hours';
  select * into a from public.learn_assessment_attempts where user_id = p_user and slug = p_slug and version = p_version and status = 'open' order by started_at desc limit 1;
  if found then
    return jsonb_build_object('attempt_id', a.id, 'seed', a.seed, 'item_ids', to_jsonb(a.item_ids), 'started_at', a.started_at, 'reused', true);
  end if;
  select count(*) into n from public.learn_assessment_attempts where user_id = p_user and slug = p_slug and version = p_version and started_at > now() - interval '24 hours';
  if n >= p_max_per_day then raise exception 'rate_limited: assessment attempt limit reached, try again later'; end if;
  perform public.learn_enroll(p_user, p_slug, p_version);
  insert into public.learn_assessment_attempts (user_id, slug, version, seed, item_ids) values (p_user, p_slug, p_version, p_seed, p_item_ids) returning * into a;
  return jsonb_build_object('attempt_id', a.id, 'seed', a.seed, 'item_ids', to_jsonb(a.item_ids), 'started_at', a.started_at, 'reused', false);
end $$;
revoke all on function public.learn_start_attempt(uuid,text,text,text,text[],integer) from public, anon, authenticated;
grant execute on function public.learn_start_attempt(uuid,text,text,text,text[],integer) to service_role;

-- Writes the graded result once. p_answers: [{item_id, skill, choice (shown index or null), correct}] for EVERY served item.
create or replace function public.learn_grade_attempt(p_user uuid, p_attempt uuid, p_answers jsonb, p_skill_scores jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare a public.learn_assessment_attempts; v public.learn_course_versions; el jsonb; n_correct integer; n_total integer; s numeric; ok boolean; ids text[];
begin
  select * into a from public.learn_assessment_attempts where id = p_attempt and user_id = p_user for update;
  if not found then raise exception 'attempt not found'; end if;
  if a.status <> 'open' then raise exception 'already_graded: this attempt is no longer open'; end if;
  select * into v from public.learn_course_versions where slug = a.slug and version = a.version;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) <> cardinality(a.item_ids) then raise exception 'answers must cover every served item'; end if;
  select array_agg(e ->> 'item_id') into ids from jsonb_array_elements(p_answers) e;
  if (select count(distinct x) from unnest(ids) x) <> cardinality(a.item_ids) or exists (select 1 from unnest(ids) x where x is null or not (x = any (a.item_ids))) then raise exception 'answers do not match the served items'; end if;
  for el in select * from jsonb_array_elements(p_answers) loop
    insert into public.learn_assessment_answers (attempt_id, item_id, skill, choice, correct)
    values (a.id, el ->> 'item_id', el ->> 'skill', nullif(el ->> 'choice', '')::smallint, (el ->> 'correct')::boolean);
  end loop;
  select count(*) filter (where correct), count(*) into n_correct, n_total from public.learn_assessment_answers where attempt_id = a.id;
  s := round(n_correct::numeric / n_total, 4);
  ok := (n_correct::numeric / n_total) >= v.pass_mark;
  update public.learn_assessment_attempts set status = 'graded', submitted_at = now(), correct = n_correct, total = n_total, score = s, passed = ok, skill_scores = coalesce(p_skill_scores, '[]'::jsonb) where id = a.id;
  return jsonb_build_object('attempt_id', a.id, 'correct', n_correct, 'total', n_total, 'score', s, 'passed', ok, 'pass_mark', v.pass_mark);
end $$;
revoke all on function public.learn_grade_attempt(uuid,uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.learn_grade_attempt(uuid,uuid,jsonb,jsonb) to service_role;
