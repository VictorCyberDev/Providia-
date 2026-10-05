-- Referee links: the student shares a draft; the referee opens /r/<token>, edits, approves (signs) and downloads it.
-- Only the server (secret key) writes; the student can read their own shares.
create table if not exists public.letter_shares (
  token text primary key,
  owner uuid not null references auth.users on delete cascade,
  letter_id text not null,
  student_name text not null default '',
  referee_name text not null default '',
  referee_email text,
  details jsonb,
  letter_date timestamptz not null default now(),
  text text not null,
  referee_text text,
  note text,
  status text not null default 'not-opened' check (status in ('not-opened', 'opened', 'changes', 'signed')),
  revoked boolean not null default false,
  emailed_at timestamptz,
  opened_at timestamptz,
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 days',
  unique (owner, letter_id)
);
alter table public.letter_shares enable row level security;
create policy "own shares read" on public.letter_shares for select using (auth.uid() = owner);
