alter table public.ambassadors add column if not exists applicant_name text;
alter table public.ambassadors add column if not exists applicant_email text;

update public.ambassadors a
set applicant_name = nullif(btrim(p.full_name), '')
from public.profiles p
where p.id = a.user_id and (a.applicant_name is null or btrim(a.applicant_name) = '');

update public.ambassadors a
set applicant_email = lower(nullif(btrim(u.email), ''))
from auth.users u
where u.id = a.user_id and (a.applicant_email is null or btrim(a.applicant_email) = '');

update public.ambassadors set applicant_name = 'Providia member' where applicant_name is null or btrim(applicant_name) = '';
update public.ambassadors set applicant_email = concat('missing+', id::text, '@invalid.providia.local') where applicant_email is null or btrim(applicant_email) = '';

alter table public.ambassadors alter column applicant_name set not null;
alter table public.ambassadors alter column applicant_email set not null;
alter table public.ambassadors add constraint ambassadors_applicant_name_length check (char_length(btrim(applicant_name)) between 2 and 160) not valid;
alter table public.ambassadors validate constraint ambassadors_applicant_name_length;
alter table public.ambassadors add constraint ambassadors_applicant_email_length check (char_length(btrim(applicant_email)) between 3 and 320) not valid;
alter table public.ambassadors validate constraint ambassadors_applicant_email_length;

create index if not exists ambassadors_applicant_email_idx on public.ambassadors (lower(applicant_email));

create or replace function public.ambassador_apply_v3(
  p_user uuid, p_name text, p_email text, p_institution text, p_country text, p_role text, p_program text,
  p_profile_url text, p_primary_channel text, p_audience_size text, p_experience text, p_motivation text,
  p_first_30_days text, p_heard_about text, p_source jsonb
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id uuid;
  v_status text;
  v_source jsonb := coalesce(p_source, '{}'::jsonb);
  v_verified_email text;
begin
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'partners:not_found' using errcode = 'P0001';
  end if;

  select lower(email) into v_verified_email from auth.users where id = p_user and email_confirmed_at is not null;
  if v_verified_email is null then
    raise exception 'partners:email_unverified' using errcode = 'P0001';
  end if;
  if lower(btrim(coalesce(p_email, ''))) <> v_verified_email then
    raise exception 'partners:email_mismatch' using errcode = 'P0001';
  end if;

  select id, status into v_id, v_status from public.ambassadors where user_id = p_user;
  if v_id is not null then
    return jsonb_build_object('ambassadorId', v_id, 'status', v_status, 'created', false);
  end if;

  if length(btrim(coalesce(p_name, ''))) not between 2 and 160
     or length(btrim(coalesce(p_email, ''))) not between 3 and 320
     or length(btrim(coalesce(p_institution, ''))) not between 2 and 160
     or length(btrim(coalesce(p_role, ''))) not between 2 and 80
     or length(btrim(coalesce(p_primary_channel, ''))) not between 2 and 80
     or length(btrim(coalesce(p_experience, ''))) not between 20 and 1200
     or length(btrim(coalesce(p_motivation, ''))) not between 20 and 800
     or length(btrim(coalesce(p_first_30_days, ''))) not between 20 and 1200 then
    raise exception 'partners:invalid' using errcode = 'P0001';
  end if;

  if jsonb_typeof(v_source) <> 'object' then v_source := '{}'::jsonb; end if;

  insert into public.ambassadors (
    user_id, applicant_name, applicant_email, institution, country, role, program, profile_url, primary_channel,
    audience_size, experience, motivation, first_30_days, heard_about, application_source
  ) values (
    p_user, btrim(p_name), v_verified_email, btrim(p_institution), left(btrim(coalesce(p_country, '')), 80),
    left(btrim(coalesce(p_role, '')), 80), left(btrim(coalesce(p_program, '')), 160), left(btrim(coalesce(p_profile_url, '')), 500),
    left(btrim(coalesce(p_primary_channel, '')), 80), left(btrim(coalesce(p_audience_size, '')), 80), left(btrim(coalesce(p_experience, '')), 1200),
    left(btrim(coalesce(p_motivation, '')), 800), left(btrim(coalesce(p_first_30_days, '')), 1200), left(btrim(coalesce(p_heard_about, '')), 120), v_source
  ) returning id into v_id;

  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note)
  values (v_id, null, 'applied', 'applicant', 'v3 application with verified identity');

  return jsonb_build_object('ambassadorId', v_id, 'status', 'applied', 'created', true);
end $function$;

revoke all on function public.ambassador_apply_v3(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.ambassador_apply_v3(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,jsonb) to service_role;
