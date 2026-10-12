-- M1 — correlate client/server errors with the exact Vercel build and Git commit.
-- Existing rows remain valid and intentionally have NULL release identity.

alter table public.error_events
  add column if not exists deployment_id text,
  add column if not exists git_sha text;

comment on column public.error_events.deployment_id is
  'Vercel deployment id active when the error was recorded, when available.';
comment on column public.error_events.git_sha is
  'Git commit SHA active when the error was recorded, when available.';

create index if not exists error_events_deployment_at
  on public.error_events (deployment_id, at desc)
  where deployment_id is not null;
