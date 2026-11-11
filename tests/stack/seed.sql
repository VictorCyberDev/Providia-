-- Seed for the integrated local acceptance stack: ONLY what the product needs to start, plus the cast of test accounts.
-- Everything else (applications, links, payments, ...) is created by the scenarios through the real code paths.
-- Passwords are PLAIN TEXT in encrypted_password because the supabase shim (a test double) compares them literally.
\set ON_ERROR_STOP on

-- the live campaign the product needs before anyone can be provisioned
insert into public.ambassador_campaigns (slug, name, description, status, created_by)
values ('ambassador-evergreen', 'Ambassador evergreen', 'Always-on campaign for the Providia Ambassador programme.', 'live', 'owner@stack.test');

-- accounts (email already confirmed: they are verified Providia members). Profiles are created by the real on_auth_user_created trigger.
insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin@stack.test',  'Stack-pass-1!', now() - interval '30 days', '{"full_name":"Stack Admin"}',       now() - interval '30 days'),
  ('00000000-0000-4000-8000-0000000000b1', 'ada@stack.test',    'Stack-pass-1!', now() - interval '20 days', '{"full_name":"Ada Stackwell"}',     now() - interval '20 days'),
  ('00000000-0000-4000-8000-0000000000b2', 'bola@stack.test',   'Stack-pass-1!', now() - interval '20 days', '{"full_name":"Bola Nocampus"}',     now() - interval '20 days'),
  ('00000000-0000-4000-8000-0000000000b3', 'chidi@stack.test',  'Stack-pass-1!', now() - interval '20 days', '{"full_name":"Chidi Retryman"}',    now() - interval '20 days'),
  ('00000000-0000-4000-8000-0000000000c1', 'payer@stack.test',  'Stack-pass-1!', now() - interval '20 days', '{"full_name":"Pat Payer"}',         now() - interval '20 days');
