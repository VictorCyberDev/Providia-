-- Ambassador funnel v2: credible applications, optional geography, source capture and aggregate admin attribution.
-- Backward compatible with the original M23 ambassador rows and RPCs.

alter table public.ambassadors
  drop constraint if exists ambassadors_country_check;

alter table public.ambassadors
  add column if not exists role text not null default '',
  add column if not exists program text not null default '',
  add column if not exists profile_url text not null default '',
  add column if not exists primary_channel text not null default '',
  add column if not exists audience_size text not null default '',
  add column if not exists experience text not null default '',
  add column if not exists first_30_days text not null default '',
  add column if not exists heard_about text not null default '',
  add column if not exists application_source jsonb not null default '{}'::jsonb;

alter table public.ambassadors
  add constraint ambassadors_country_v2_check check (length(country) <= 80),
  add constraint ambassadors_role_check check (length(role) <= 80),
  add constraint ambassadors_program_check check (length(program) <= 160),
  add constraint ambassadors_profile_url_check check (length(profile_url) <= 500),
  add constraint ambassadors_primary_channel_check check (length(primary_channel) <= 80),
  add constraint ambassadors_audience_size_check check (length(audience_size) <= 80),
  add constraint ambassadors_experience_check check (length(experience) <= 1200),
  add constraint ambassadors_first_30_days_check check (length(first_30_days) <= 1200),
  add constraint ambassadors_heard_about_check check (length(heard_about) <= 120),
  add constraint ambassadors_application_source_object_check check (jsonb_typeof(application_source) = 'object');

create or replace function public.ambassador_apply_v2(
  p_user uuid,
  p_institution text,
  p_country text,
  p_role text,
  p_program text,
  p_profile_url text,
  p_primary_channel text,
  p_audience_size text,
  p_experience text,
  p_motivation text,
  p_first_30_days text,
  p_heard_about text,
  p_source jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_status text;
  v_source jsonb := coalesce(p_source, '{}'::jsonb);
begin
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'partners:not_found' using errcode = 'P0001';
  end if;

  select id, status into v_id, v_status from public.ambassadors where user_id = p_user;
  if v_id is not null then
    return jsonb_build_object('ambassadorId', v_id, 'status', v_status, 'created', false);
  end if;

  if length(btrim(coalesce(p_institution, ''))) not between 2 and 160
     or length(btrim(coalesce(p_role, ''))) not between 2 and 80
     or length(btrim(coalesce(p_primary_channel, ''))) not between 2 and 80
     or length(btrim(coalesce(p_experience, ''))) not between 20 and 1200
     or length(btrim(coalesce(p_motivation, ''))) not between 20 and 800
     or length(btrim(coalesce(p_first_30_days, ''))) not between 20 and 1200 then
    raise exception 'partners:invalid' using errcode = 'P0001';
  end if;

  if jsonb_typeof(v_source) <> 'object' then v_source := '{}'::jsonb; end if;

  insert into public.ambassadors (
    user_id, institution, country, role, program, profile_url, primary_channel,
    audience_size, experience, motivation, first_30_days, heard_about, application_source
  ) values (
    p_user,
    btrim(p_institution),
    left(btrim(coalesce(p_country, '')), 80),
    left(btrim(coalesce(p_role, '')), 80),
    left(btrim(coalesce(p_program, '')), 160),
    left(btrim(coalesce(p_profile_url, '')), 500),
    left(btrim(coalesce(p_primary_channel, '')), 80),
    left(btrim(coalesce(p_audience_size, '')), 80),
    left(btrim(coalesce(p_experience, '')), 1200),
    left(btrim(coalesce(p_motivation, '')), 800),
    left(btrim(coalesce(p_first_30_days, '')), 1200),
    left(btrim(coalesce(p_heard_about, '')), 120),
    v_source
  ) returning id into v_id;

  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note)
  values (v_id, null, 'applied', 'applicant', 'v2 application');

  return jsonb_build_object('ambassadorId', v_id, 'status', 'applied', 'created', true);
end $$;

revoke all on function public.ambassador_apply_v2(uuid,text,text,text,text,text,text,text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.ambassador_apply_v2(uuid,text,text,text,text,text,text,text,text,text,text,text,jsonb) to service_role;

create or replace function public.ambassador_admin_list(p_status text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'status', a.status,
      'institution', a.institution,
      'country', a.country,
      'role', a.role,
      'program', a.program,
      'profileUrl', a.profile_url,
      'primaryChannel', a.primary_channel,
      'audienceSize', a.audience_size,
      'experience', a.experience,
      'motivation', a.motivation,
      'first30Days', a.first_30_days,
      'heardAbout', a.heard_about,
      'source', a.application_source,
      'appliedAt', a.applied_at,
      'decidedAt', a.decided_at,
      'activatedAt', a.activated_at,
      'decidedBy', a.decided_by,
      'note', a.note,
      'visits', (select coalesce(sum(v.visits), 0) from public.referral_link_visits v join public.referral_links l on l.id = v.link_id where l.ambassador_id = a.id),
      'signups', (select count(*) from public.referral_attributions r where r.ambassador_id = a.id and r.status in ('pending', 'activated')),
      'activated', (select count(*) from public.referral_attributions r where r.ambassador_id = a.id and r.status = 'activated'),
      'outcomes', (select count(distinct e.referred_id) from public.referral_funnel_events e where e.ambassador_id = a.id and e.kind = 'outcome')
    ) order by a.applied_at desc
  ), '[]'::jsonb)
  from public.ambassadors a
  where p_status is null or a.status = p_status
$$;

revoke all on function public.ambassador_admin_list(text) from public, anon, authenticated;
grant execute on function public.ambassador_admin_list(text) to service_role;
