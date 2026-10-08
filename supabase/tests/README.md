# Database tests (local only, never against production)

`0016_paystack_entitlements.sql` checks the Paystack entitlement model in `migrations/0016_paystack.sql`
against a throwaway local PostgreSQL 16 that mirrors the production tables and roles (`0016_base_mirror.sql`).

    createdb t
    psql -d t -v ON_ERROR_STOP=1 -f supabase/tests/0016_base_mirror.sql
    psql -d t -v ON_ERROR_STOP=1 -f supabase/migrations/0016_paystack.sql
    psql -d t -v ON_ERROR_STOP=1 -f supabase/tests/0016_paystack_entitlements.sql   # prints PASS lines, stops on a failure

Concurrency (return page and webhook at the same moment) and role permissions were checked by hand with two
sessions and `set role anon | authenticated | service_role`; see the Deploy 1 preflight report.
