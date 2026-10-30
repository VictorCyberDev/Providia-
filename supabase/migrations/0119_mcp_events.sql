-- 0119_mcp_events: coarse analytics for the public MCP endpoint. No arguments, no conversation text, no user identity. Service-role only.
-- Rollback: drop table public.mcp_events;
create table if not exists public.mcp_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  tool text check (tool is null or tool ~ '^[a-z_]{2,40}$'),
  ok boolean not null,
  platform text not null default 'other' check (platform in ('chatgpt', 'claude', 'other'))
);
create index if not exists mcp_events_at on public.mcp_events (at desc);
alter table public.mcp_events enable row level security;
revoke all on public.mcp_events from anon, authenticated;
