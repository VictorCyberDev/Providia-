#!/usr/bin/env bash
# Replays supabase/migrations/*.sql in order on a scratch local Postgres with minimal stubs for the Supabase-managed
# pieces (roles, auth, vault, pg_cron, pg_net, storage). It proves a FRESH database builds from the repository alone.
# It does not touch any hosted database. Usage: PGHOST=/tmp PGPORT=5544 PGUSER=postgres scripts/rehearse-migrations.sh
set -euo pipefail
DB=${REHEARSAL_DB:-rehearsal}
P="psql -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null 2>&1 || true
$P -d postgres -c "do \$\$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end \$\$" >/dev/null
$P -d postgres -c "alter database $DB set search_path = \"\$user\", public, extensions" >/dev/null
$P -d "$DB" >/dev/null 2>&1 <<'SQL'
create schema extensions; create extension pgcrypto with schema extensions; create extension pg_trgm with schema extensions;
create schema auth;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, created_at timestamptz default now(), raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}', last_sign_in_at timestamptz, email_confirmed_at timestamptz, encrypted_password text, phone text, deleted_at timestamptz, banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create function auth.role() returns text language sql stable as $$ select 'anon' $$;
create table auth.identities(id uuid default gen_random_uuid(), user_id uuid, provider text, identity_data jsonb default '{}');
create schema vault; create table vault.secrets(id uuid default gen_random_uuid(), name text, description text, secret text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(s text, n text, d text default null) returns uuid language sql as $$ insert into vault.secrets(name,description,secret) values(n,d,s) returning id $$;
create schema cron; create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.unschedule(n text) returns boolean language sql as $$ select true $$; create function cron.unschedule(j bigint) returns boolean language sql as $$ select true $$; create table cron.job(jobid bigint generated always as identity, jobname text);
create schema net; create function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 1000) returns bigint language sql as $$ select 1::bigint $$;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
SQL
for f in supabase/migrations/*.sql; do
  # pg_cron / pg_net are provided by Supabase; the stubs above stand in for them.
  if ! out=$(sed -E '/create extension if not exists (pg_cron|pg_net)/d' "$f" | $P -d "$DB" -f - 2>&1); then echo "FAIL $f"; echo "$out" | grep -E "ERROR|HINT|LINE" | head -6; exit 1; fi
  echo "ok $(basename "$f")"
done
for t in tests/sql/*.sql; do [ -e "$t" ] || continue; out=$($P -d "$DB" -f "$t" 2>&1) || { echo "SQL TEST FAILED $t"; echo "$out" | head -8; exit 1; }; echo "ok sql-test $(basename "$t")"; done
echo "REHEARSAL PASSED: $(ls supabase/migrations/*.sql | wc -l) migrations applied to a fresh database"
