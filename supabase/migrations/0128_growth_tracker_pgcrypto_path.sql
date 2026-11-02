-- pgcrypto is installed in the extensions schema on Supabase.
-- Keep the tracker security-definer functions pinned to the schemas they need.
-- Growth Tracker release marker: schema already applied and acceptance-tested in production.
alter function public.growth_tracker_publish_seo(jsonb) set search_path = public, extensions, pg_temp;
alter function public.growth_tracker_upsert_prospect(jsonb) set search_path = public, extensions, pg_temp;
