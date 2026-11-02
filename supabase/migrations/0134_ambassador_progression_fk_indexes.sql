create index if not exists ambassador_approval_invites_user_idx on public.ambassador_approval_invites(user_id);
create index if not exists ambassador_reward_catalog_level_idx on public.ambassador_reward_catalog(unlock_level);
create index if not exists ambassador_reward_grants_reward_idx on public.ambassador_reward_grants(reward_key);
create index if not exists ambassadors_level_override_idx on public.ambassadors(level_override) where level_override is not null;
