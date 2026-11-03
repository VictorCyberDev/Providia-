-- 0138 Context Engine: separate citizenship / education / residence / destination countries, with provenance.
--
-- ROOT CAUSE FIXED HERE: handle_new_user() inserted only (id, full_name). The country and level a person chose at
-- sign-up travel in auth metadata (raw_user_meta_data) and were ignored, so public.profiles.country stayed '' for
-- every account. Only the user_state JSON copy carried it, so server-side readers (admin, pricing, marketing) saw nothing,
-- and a sign-up finished in a different tab (the email link) lost it entirely.
--
-- Dependencies: 0001 (profiles), 0007 (user_state), 0075 (latest handle_new_user, referral_attach, confirm_referral).
-- Compatibility: purely additive. Nothing dropped or renamed; `profiles.country` stays and is kept in step with
-- education_country. Old clients that only know `country` keep working. Safe to re-run.
-- Rollback (manual): alter table public.profiles drop column if exists citizenship_countries, ... (columns below);
--   re-create handle_new_user from 0075.

alter table public.profiles add column if not exists citizenship_countries text[];
alter table public.profiles add column if not exists education_country text;
alter table public.profiles add column if not exists residence_country text;
alter table public.profiles add column if not exists destination_countries text[];
-- { "educationCountry": { "source": "user|signup|institution|ip|imported", "confidence": "confirmed|inferred|unknown", "at": "..." }, ... }
alter table public.profiles add column if not exists location_provenance jsonb not null default '{}'::jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_education_country_iso2') then
    alter table public.profiles add constraint profiles_education_country_iso2 check (education_country is null or education_country ~ '^[A-Z]{2}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_residence_country_iso2') then
    alter table public.profiles add constraint profiles_residence_country_iso2 check (residence_country is null or residence_country ~ '^[A-Z]{2}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_citizenship_max') then
    alter table public.profiles add constraint profiles_citizenship_max check (citizenship_countries is null or cardinality(citizenship_countries) <= 5) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_destination_max') then
    alter table public.profiles add constraint profiles_destination_max check (destination_countries is null or cardinality(destination_countries) <= 20) not valid;
  end if;
end $$;

-- ───────── Repair existing accounts (no invented values) ─────────
-- 1. Recover the country/level the person already gave us, from their own synced copy (user_state), where the server column is empty.
update public.profiles p
   set country = u.state->'profile'->>'country'
  from public.user_state u
 where u.user_id = p.id
   and coalesce(p.country, '') = ''
   and (u.state->'profile'->>'country') ~ '^[A-Z]{2}$';

update public.profiles p
   set level = u.state->'profile'->>'level'
  from public.user_state u
 where u.user_id = p.id
   and p.level is null
   and (u.state->'profile'->>'level') in ('secondary', 'undergraduate', 'postgraduate');

-- 2. The legacy single `country` becomes a MIGRATION CANDIDATE for education_country, marked inferred so the app asks
--    "We currently use Nigeria as your education country. Is that right?" once. It is not promoted to confirmed.
update public.profiles
   set education_country = country,
       location_provenance = location_provenance || jsonb_build_object('educationCountry', jsonb_build_object('source', 'imported', 'confidence', 'inferred', 'at', now()))
 where education_country is null and country ~ '^[A-Z]{2}$';

-- ───────── Sign-up now persists what the person chose ─────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_country text := upper(coalesce(new.raw_user_meta_data->>'country', ''));
  v_level text := new.raw_user_meta_data->>'level';
  -- Sign-up never CONFIRMS an education country (the sign-up chip is also the phone dialling country). Always a suggestion.
  v_conf text := 'inferred';
begin
  if v_country !~ '^[A-Z]{2}$' then v_country := ''; end if;
  if v_level is null or v_level not in ('secondary', 'undergraduate', 'postgraduate') then v_level := null; end if;
  insert into profiles (id, full_name, country, level, education_country, location_provenance)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    v_country,
    v_level,
    nullif(v_country, ''),
    case when v_country = '' then '{}'::jsonb
         else jsonb_build_object('educationCountry', jsonb_build_object('source', case when new.raw_user_meta_data->>'country_source' = 'ip' then 'ip' else 'signup' end, 'confidence', v_conf, 'at', now())) end
  );
  if new.raw_user_meta_data ? 'ref' then
    begin
      perform public.referral_attach(new.id, new.raw_user_meta_data->>'ref');
    exception when others then
      raise warning 'referral_attach failed: %', sqlerrm;
    end;
  end if;
  if new.email_confirmed_at is not null then perform confirm_referral(new.id); end if;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ───────── The merge rule, enforced on the server ─────────
-- Apply an incoming fact? A person's own statement always wins. Confirmed data is never overwritten by an IP guess.
-- Otherwise the more confident fact wins; on a tie the newer one wins. An IP source can never be "confirmed".
create or replace function public.profile_fact_applies(p_has boolean, p_cur_conf text, p_cur_src text, p_src text, p_conf text) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select case
    when not coalesce(p_has, false) then true
    when p_src = 'user' then true
    -- An IP hint may fill a gap or refresh an earlier IP hint. It never replaces anything a person (or sign-up, or an import) said.
    when p_src = 'ip' and p_cur_src is distinct from 'ip' then false
    else (case when p_src = 'ip' and p_conf = 'confirmed' then 1 else (case p_conf when 'confirmed' then 2 when 'inferred' then 1 else 0 end) end)
         >= (case p_cur_conf when 'confirmed' then 2 when 'inferred' then 1 else 0 end)
  end
$$;

create or replace function public.profile_apply_context(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_prov jsonb;
  v_edu jsonb := p->'educationCountry';
  v_res jsonb := p->'residenceCountry';
  v_cit jsonb := p->'citizenshipCountries';
  v_dest jsonb := p->'destinationCountries';
  v_row public.profiles%rowtype;
  v_val text; v_src text; v_conf text; v_arr text[];
begin
  if v_uid is null then raise exception 'profile:signed-out' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'profile:invalid' using errcode = 'P0001'; end if;
  select * into v_row from public.profiles where id = v_uid for update;
  if not found then raise exception 'profile:missing' using errcode = 'P0001'; end if;
  v_prov := coalesce(v_row.location_provenance, '{}'::jsonb);

  -- education country (also keeps the legacy `country` column in step)
  if jsonb_typeof(v_edu) = 'object' then
    v_val := upper(coalesce(v_edu->>'value', '')); v_src := coalesce(v_edu->>'source', 'user'); v_conf := coalesce(v_edu->>'confidence', 'inferred');
    if v_val ~ '^[A-Z]{2}$' and v_src in ('user', 'signup', 'institution', 'ip', 'imported') and v_conf in ('confirmed', 'inferred', 'unknown') then
      if v_src = 'ip' and v_conf = 'confirmed' then v_conf := 'inferred'; end if;
      if public.profile_fact_applies(v_row.education_country is not null, v_prov->'educationCountry'->>'confidence', v_prov->'educationCountry'->>'source', v_src, v_conf) then
        update public.profiles set education_country = v_val, country = v_val, updated_at = now() where id = v_uid;
        v_prov := v_prov || jsonb_build_object('educationCountry', jsonb_build_object('source', v_src, 'confidence', v_conf, 'at', now()));
      end if;
    end if;
  end if;

  -- residence country
  if jsonb_typeof(v_res) = 'object' then
    v_val := upper(coalesce(v_res->>'value', '')); v_src := coalesce(v_res->>'source', 'user'); v_conf := coalesce(v_res->>'confidence', 'inferred');
    if v_val ~ '^[A-Z]{2}$' and v_src in ('user', 'signup', 'institution', 'ip', 'imported') and v_conf in ('confirmed', 'inferred', 'unknown') then
      if v_src = 'ip' and v_conf = 'confirmed' then v_conf := 'inferred'; end if;
      if public.profile_fact_applies(v_row.residence_country is not null, v_prov->'residenceCountry'->>'confidence', v_prov->'residenceCountry'->>'source', v_src, v_conf) then
        update public.profiles set residence_country = v_val, updated_at = now() where id = v_uid;
        v_prov := v_prov || jsonb_build_object('residenceCountry', jsonb_build_object('source', v_src, 'confidence', v_conf, 'at', now()));
      end if;
    end if;
  end if;

  -- citizenship (the person's own statement only; an IP can never state citizenship)
  if jsonb_typeof(v_cit) = 'object' and coalesce(v_cit->>'source', 'user') <> 'ip' and jsonb_typeof(v_cit->'value') = 'array' then
    select coalesce(array_agg(distinct upper(x)), '{}') into v_arr from jsonb_array_elements_text(v_cit->'value') x where upper(x) ~ '^[A-Z]{2}$';
    if cardinality(v_arr) between 1 and 5 then
      v_conf := coalesce(v_cit->>'confidence', 'confirmed'); v_src := coalesce(v_cit->>'source', 'user');
      if public.profile_fact_applies(v_row.citizenship_countries is not null, v_prov->'citizenshipCountries'->>'confidence', v_prov->'citizenshipCountries'->>'source', v_src, v_conf) then
        update public.profiles set citizenship_countries = v_arr, updated_at = now() where id = v_uid;
        v_prov := v_prov || jsonb_build_object('citizenshipCountries', jsonb_build_object('source', v_src, 'confidence', v_conf, 'at', now()));
      end if;
    end if;
  end if;

  -- destination preferences (always the person's choice)
  if jsonb_typeof(v_dest) = 'array' then
    select coalesce(array_agg(distinct upper(x)), '{}') into v_arr from jsonb_array_elements_text(v_dest) x where upper(x) ~ '^[A-Z]{2}$';
    update public.profiles set destination_countries = v_arr[1:20], updated_at = now() where id = v_uid;
  end if;

  update public.profiles set location_provenance = v_prov where id = v_uid;
  return jsonb_build_object('ok', true, 'provenance', v_prov);
end $$;

revoke all on function public.profile_apply_context(jsonb) from public, anon;
grant execute on function public.profile_apply_context(jsonb) to authenticated;
revoke all on function public.profile_fact_applies(boolean, text, text, text, text) from public, anon;
grant execute on function public.profile_fact_applies(boolean, text, text, text, text) to authenticated;

-- Column access: the new columns are written ONLY through profile_apply_context (so the merge rule cannot be bypassed).
-- Reads are already covered by the "own profile read" policy. The existing UPDATE grant list (0001) is unchanged.
