-- M2 security hardening — freeze search paths for private domain helper functions.
--
-- These helpers only use pg_catalog built-ins. Pinning search_path removes mutable-path
-- ambiguity and keeps the M2 private domain boundary explicit.

alter function private.opportunity_programme_slug(text)
  set search_path = pg_catalog;

alter function private.opportunity_cycle_key(text, text)
  set search_path = pg_catalog;

alter function private.opportunity_programme_name(text)
  set search_path = pg_catalog;

alter function private.opportunity_domain_kind(jsonb)
  set search_path = pg_catalog;
