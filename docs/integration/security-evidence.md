# Integration notes: security-evidence workstream

For the orchestrator. Everything not listed here is already applied on branch `ws/sec-evidence`.

## Migration

- `supabase/migrations/0105_security_evidence_hardening.sql` must be applied before the code is deployed (the launch store reads `launch_rate_events`, the mastery store calls `mastery_record_attempt`). It is additive; rollback is in its header.

## Shared files this branch touched (minimal edits)

- `src/components/auth/session.ts` and `src/components/system/SessionExpiredForm.tsx`: `safeNext` now delegates to `src/lib/safe-next.ts` (open redirect fix, S-05).
- `src/domain/learn/completion.ts`: one more line in `CERTIFICATE_NOT_CLAIMED` (S-10).

## Changes the orchestrator should apply (shared files this workstream does not own)

Replace the email-only admin test with the confirmed-email rule from `@/lib/security/admin-identity` (edge safe, pure):

1. `src/proxy.ts`: `if (!isAdminEmail(user.email))` -> `if (!isConfirmedAdmin(user))`.
2. `src/lib/control-room/server.ts` line ~37: `isAdminEmail(data.user.email)` -> `isConfirmedAdmin(data.user)`.
3. `src/lib/partners/http.ts` line ~49: `isAdminEmail(r.user.email)` -> `isConfirmedAdmin(r.user)`.
4. `src/lib/plan-server.ts`: `const admin = isAdminEmail(who.user.email)` -> `isConfirmedAdmin(who.user)`.

Also worth doing once: confirm in the Supabase dashboard that "Confirm email" is enabled for email sign-ups.

## Allow list for the SQL catalogue test

`tests/sql/security-evidence.sql` fails if a `SECURITY DEFINER` function in `public` becomes callable by `anon` or `authenticated`, or has no pinned `search_path`, unless it is on the reviewed allow list at the top of the file. Later workstreams that add such a function must review it and extend that list.
