-- Release hardening after the Nov 1 closure.
-- Preserve existing authorization semantics while avoiding per-row auth.uid()
-- re-evaluation, and remove one provably duplicate growth_decisions index.

begin;

-- These policies retain the same role, command and ownership predicate as
-- production. Wrapping auth.uid() in a scalar subquery lets Postgres evaluate
-- it once per statement instead of once per row.
drop policy if exists "own ambassador row" on public.ambassadors;
create policy "own ambassador row"
on public.ambassadors
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "own referral links" on public.referral_links;
create policy "own referral links"
on public.referral_links
for select
to authenticated
using ((select auth.uid()) = owner_id);

drop policy if exists "own shares" on public.referral_shares;
create policy "own shares"
on public.referral_shares
for select
to authenticated
using ((select auth.uid()) = owner_id);

-- cr_growth_decisions_decided and growth_decisions_at are identical btree
-- indexes on (decided_at DESC). Keep the canonical growth_decisions_at index.
drop index if exists public.cr_growth_decisions_decided;

commit;
