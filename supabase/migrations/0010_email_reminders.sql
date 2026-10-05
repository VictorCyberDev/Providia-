-- Reminder and digest emails: what was sent (so nothing is sent twice) and who unsubscribed from which kind.
create table if not exists public.email_log (
  user_id uuid not null references auth.users on delete cascade,
  key text not null,            -- e.g. 'deadline7:<slug>', 'digest:<slug>'
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.email_log enable row level security;

create table if not exists public.email_optouts (
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('reminders', 'digest')),
  at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.email_optouts enable row level security;
-- No policies: only the server (secret key) reads or writes these.
