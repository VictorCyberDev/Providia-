create table public.analytics_events (
  id bigint generated always as identity,
  "at" timestamptz not null,
  name text not null,
  kind text not null default 'event',
  session_id text
);
insert into public.analytics_events ("at",name,session_id) values
  ('2026-12-03 01:00+00','scholarship_save_signup_start','A'),
  ('2026-12-03 01:02+00','scholarship_save_signup_start','A'),
  ('2026-12-03 01:03+00','scholarship_save_signup_complete','A'),
  ('2026-12-03 01:04+00','scholarship_save_signup_complete','A'),
  ('2026-12-03 01:05+00','scholarship_save_signup_start','B'),
  ('2026-12-03 01:35+00','scholarship_save_signup_complete','B'),
  ('2026-12-03 02:55+00','scholarship_save_signup_start','C'),
  ('2026-12-03 02:57+00','scholarship_save_signup_complete','C'),
  ('2026-12-03 00:01+00','scholarship_save_signup_complete','D'),
  ('2026-12-02 23:56+00','scholarship_save_signup_start','E'),
  ('2026-12-03 00:06+00','scholarship_save_signup_complete','E'),
  ('2026-12-16 23:59+00','scholarship_save_signup_start','F'),
  ('2026-12-17 00:05+00','scholarship_save_signup_start','F'),
  ('2026-12-17 00:15+00','scholarship_save_signup_complete','F'),
  ('2026-12-03 00:45+00','scholarship_save_signup_start',null);
