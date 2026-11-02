-- Cover foreign keys introduced by the Growth Portfolio control plane.
create index if not exists ambassador_mission_templates_engine_idx on public.ambassador_mission_templates(engine_id);
create index if not exists ambassador_missions_campaign_idx on public.ambassador_missions(campaign_id);
create index if not exists ambassador_missions_template_idx on public.ambassador_missions(template_id);
create index if not exists growth_allocations_engine_idx on public.growth_allocations(engine_id);
create index if not exists growth_competitor_obs_response_engine_idx on public.growth_competitor_observations(response_engine_id);
create index if not exists growth_competitor_obs_run_idx on public.growth_competitor_observations(run_id);
create index if not exists growth_engine_registry_last_run_idx on public.growth_engine_registry(last_run_id);
create index if not exists growth_tool_definitions_engine_idx on public.growth_tool_definitions(engine_id);
create index if not exists growth_tool_runs_engine_idx on public.growth_tool_runs(engine_id);
create index if not exists growth_tool_runs_growth_run_idx on public.growth_tool_runs(growth_run_id);
create index if not exists product_journey_growth_run_idx on public.product_journey_events(growth_run_id);
