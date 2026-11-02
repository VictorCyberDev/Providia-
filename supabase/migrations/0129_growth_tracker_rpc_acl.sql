-- Restrict Growth Tracker SECURITY DEFINER RPCs to the service role only.
revoke all on function public.growth_tracker_start_run(text) from public, anon, authenticated;
revoke all on function public.growth_tracker_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.growth_tracker_link_artifact(uuid,text,text,text,text,text,text,numeric,numeric,jsonb) from public, anon, authenticated;
revoke all on function public.growth_tracker_publish_seo(jsonb) from public, anon, authenticated;
revoke all on function public.growth_tracker_upsert_prospect(jsonb) from public, anon, authenticated;
revoke all on function public.growth_tracker_record_intervention(jsonb) from public, anon, authenticated;
revoke all on function public.growth_tracker_complete_run(uuid) from public, anon, authenticated;

grant execute on function public.growth_tracker_start_run(text) to service_role;
grant execute on function public.growth_tracker_snapshot(uuid) to service_role;
grant execute on function public.growth_tracker_link_artifact(uuid,text,text,text,text,text,text,numeric,numeric,jsonb) to service_role;
grant execute on function public.growth_tracker_publish_seo(jsonb) to service_role;
grant execute on function public.growth_tracker_upsert_prospect(jsonb) to service_role;
grant execute on function public.growth_tracker_record_intervention(jsonb) to service_role;
grant execute on function public.growth_tracker_complete_run(uuid) to service_role;
