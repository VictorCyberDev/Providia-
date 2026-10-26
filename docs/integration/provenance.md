# Integration notes: provenance workstream (M12 UI and trust layer)

For the orchestrator. Shared files were not edited.

## 1. Admin nav entry (src/components/admin/AdminShell.tsx, `ADMIN_NAV`)
Add one line after the Control Room entry (import `ShieldCheck` from lucide-react, or reuse an existing icon):

    { href: "/admin/sources", label: "Sources", icon: ShieldCheck },

## 2. Sitemap
`/providers` and `/providers/<slug>` are canonical provider entities from the discovery entity index. If the sitemap does not already enumerate provider entities from `getEntityIndex`, add them; thin providers must be excluded (same rule as `listProviders` in `src/lib/sources/providers.ts`).

## 3. Migrations
`0096` and `0097` (additive, rollback comments, service role only). SQL tests in `tests/sql/provenance-*.sql` run in the rehearsal script. They were written but NOT rehearsed in this workstream (see the report).

## 4. Environment
None new. Reuses the service-role client and the repo admin check.

## 5. Existing files touched
`src/app/(web)/opportunities/[programme]/page.tsx`: two additive lines rendering `OpportunityProvenance` (panel and history). No existing behaviour changed.

## 6. Local dev note
When running `next dev` from a worktree, `next.config.ts` needs `turbopack: { root: <main checkout> }`. That tweak is not committed.
