-- M1 — semantics-preserving database performance hardening.
-- These changes do not broaden access. RLS expressions are unchanged except that
-- auth.uid() is evaluated once per statement via an initplan instead of once per row.

-- Cover current (non-legacy) foreign keys so parent updates/deletes and common
-- user-owned lookups do not degrade into sequential scans at scale.
create index if not exists trial_claims_user_id_idx on private.trial_claims (user_id);
create index if not exists applications_user_id_idx on public.applications (user_id);
create index if not exists consents_user_id_idx on public.consents (user_id);
create index if not exists inbox_user_id_idx on public.inbox (user_id);
create index if not exists letter_versions_letter_id_idx on public.letter_versions (letter_id);
create index if not exists letterhead_requests_user_id_idx on public.letterhead_requests (user_id);
create index if not exists letters_application_id_idx on public.letters (application_id);
create index if not exists letters_user_id_idx on public.letters (user_id);
create index if not exists opportunity_reports_opportunity_id_idx on public.opportunity_reports (opportunity_id);
create index if not exists opportunity_reports_user_id_idx on public.opportunity_reports (user_id);
create index if not exists profiles_referred_by_idx on public.profiles (referred_by);
create index if not exists referrals_referrer_id_idx on public.referrals (referrer_id);
create index if not exists vault_documents_user_id_idx on public.vault_documents (user_id);

alter policy "own deletion read" on public.account_deletions
  using ((select auth.uid()) = user_id);

alter policy "see my drafts" on public.ai_drafts
  using ((select auth.uid()) = user_id);

alter policy "see my feature uses" on public.ai_feature_uses
  using ((select auth.uid()) = user_id);

alter policy "see my letters usage" on public.ai_letters
  using ((select auth.uid()) = user_id);

alter policy "see my ai usage" on public.ai_usage
  using ((select auth.uid()) = user_id);

alter policy "own applications" on public.applications
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "add own consents" on public.consents
  with check ((select auth.uid()) = user_id);

alter policy "own consents" on public.consents
  using ((select auth.uid()) = user_id);

alter policy "anyone can send" on public.inbox
  with check ((user_id is null) or (user_id = (select auth.uid())));

alter policy "own shares read" on public.letter_shares
  using ((select auth.uid()) = owner);

alter policy "own letter versions" on public.letter_versions
  using (exists (
    select 1 from public.letters l
    where l.id = letter_versions.letter_id
      and l.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.letters l
    where l.id = letter_versions.letter_id
      and l.user_id = (select auth.uid())
  ));

alter policy "see my letterhead claims" on public.letterhead_claims
  using ((select auth.uid()) = user_id);

alter policy "request as yourself" on public.letterhead_requests
  with check ((select auth.uid()) = user_id);

alter policy "own letters" on public.letters
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "report as yourself" on public.opportunity_reports
  with check ((select auth.uid()) = user_id);

alter policy "own payments" on public.payments
  using ((select auth.uid()) = user_id);

alter policy "own profile read" on public.profiles
  using ((select auth.uid()) = id);

alter policy "own profile update" on public.profiles
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

alter policy "see my referrals" on public.referrals
  using ((select auth.uid()) = referrer_id);

alter policy "own state insert" on public.user_state
  with check ((select auth.uid()) = user_id);

alter policy "own state read" on public.user_state
  using ((select auth.uid()) = user_id);

alter policy "own state update" on public.user_state
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "own documents" on public.vault_documents
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
