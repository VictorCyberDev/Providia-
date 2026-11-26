# 350 international universities — document preparation and official stationery authorization

## Current release truth

- Exactly **350 institution identities** across 10 countries, 35 each: Australia, Canada, China, Germany, United Kingdom, Ghana, India, Pakistan, United States, South Africa.
- Identity research: 322 exact ROR registry matches, 21 reconciled name/website candidates, 7 institution-site identified.
- Free neutral document preparation: **350/350** using the public `/university-document-templates` directory and `/tools/scholarship-recommendation-letter?school=...`.
- **Official university-issued stationery authorized in Providia's international catalogue: 0/350**. There are no grants of rights from the 350 universities in this repository.
- Do not call either the directory, template, recommendation draft, or a downloaded PDF **official university letterhead**.
- A registry name, official website, crest URL, logo, press kit or publicly downloadable letterhead is not evidence of permission for Providia to reproduce university-issued stationery.

## Publication architecture

1. The complete identity source of truth is `src/data/institutions-global.ts`.
2. `src/lib/global-university-document-support.ts` enriches the existing 350 directory entries with explicit `draftSupported=true`, `officialStationeryAuthorized=false`, `permissionStatus=not-documented`. It does not create or copy institutional marks.
3. `/university-document-templates` lets the student search all universities, filter by country, check institutional websites and prefill the existing free referee-request/evidence brief tool.
4. The authenticated letter workflow retains visibly labeled **unofficial draft** outputs for named global schools; its school header identifies contextual affiliation, not institutional issuance.
5. The original `GLOBAL_LETTERHEADS` remains empty until separate written authorization evidence is obtained and reviewed through `scripts/build-letterheads-global.mjs`.
6. Admin-created international official stationery records have a fail-closed permission gate at `/api/letterheads`. It requires: exact institution identity from the 350 list, `stationeryAuthorization=approved`, HTTPS evidence URL, reviewer, valid nonfuture review date. The server also filters older unapproved custom records on read. This is a *structural* protection, not independent verification that a grant is legally sufficient.
7. Existing Nigerian letterhead records are not changed by the international permission gate; the Nigerian collection needs a separate branding-authorization audit.

## Obtaining actual official letterhead rights

For **each** university:

1. Identify the official brand/trademark office or the university unit with authority to approve third-party stationery production.
2. Obtain explicit written permission specifically covering **Providia distributing or rendering university-branded letterhead for students and referees**. Confirm the logo, staff authority, allowed authors, letter purpose, authenticity controls, territory, duration, revocation and privacy/security conditions.
3. Check identity, issuing department and current legal name directly with its institution website and a recognized registry.
4. Keep the license/approval evidence in a secure access-controlled repository; record a stable HTTPS location, named reviewer and date. A public brand page is never sufficient by itself.
5. If a university allows official stationery only for its faculty/staff, show an external link to its authorized process rather than redistributing the asset.
6. Publish a university-specific official entry only after a human reviewer confirms authorization plus correct source/template. Check desktop, mobile, print and PDF output. The real professor/university must still independently approve, sign and submit the reference.
7. Remove or disable any entry as soon as a grant is withdrawn or becomes unverifiable.

## Acceptance targets

- 350 discoverable neutral, institution-aware draft choices, 10 country filters, searchable institution names.
- Free tool prefilled with selected institution, usable without requiring an account.
- Official institutional templates never inferred from directory entries.
- PDF and printed outputs retain unaffiliated, clearly marked draft notice.
- New public directory has a canonical URL, footer link, and sitemap listing.
- No unauthorized logos, crests, university-issued signatures or official stationery generated.
- Future official international branding is subject to an audited permission gate.

## Verification commands

```bash
node --test tests/global-letterheads.test.mjs tests/global-university-document-support.test.mjs
npm run typecheck
npm run build
npx playwright test tests/global-university-document-support.spec.ts tests/global-letterheads-print.spec.ts --project=desktop --project=mobile-chromium
```

**Do not merge on a green Vercel build alone if page/print and authorization checks are unresolved.** Respect GitHub Actions account quota; execute locally or through an already-authorized environment if runner jobs are unavailable.
