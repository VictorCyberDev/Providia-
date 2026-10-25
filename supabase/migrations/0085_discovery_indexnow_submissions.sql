-- 0085_discovery_indexnow_submissions: idempotency ledger for IndexNow submissions (M11/M26). Additive.
--
-- One row per canonical public URL: the content hash that was last SUCCESSFULLY submitted. The submit helper
-- (src/lib/discovery/indexnow.ts) writes a row only after IndexNow answers 200/202, and submits a URL only when its
-- current hash differs, so reruns and retries never duplicate a notification and only meaningful changes are sent.
-- The table holds public URLs and hashes only: no user data.
--
-- Access: server only (service role). RLS is enabled with no policies, so anon and authenticated clients can neither read
-- nor write it.
--
-- Rollback: drop table public.discovery_indexnow_submissions;

create table if not exists public.discovery_indexnow_submissions (
  url text primary key check (char_length(url) between 8 and 2048 and url ~ '^https?://'),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{32}$'),
  submitted_at timestamptz not null default now()
);

create index if not exists discovery_indexnow_submissions_submitted_at_idx on public.discovery_indexnow_submissions (submitted_at desc);

alter table public.discovery_indexnow_submissions enable row level security;
revoke all on public.discovery_indexnow_submissions from anon, authenticated;
