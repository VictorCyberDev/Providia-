# Providia international letterhead rollout — initial 10 countries

**Scope:** IN, US, GB, PK, CA, CN, DE, AU, GH and ZA; 35 candidate institutions in each country (350 total).

**Latest ROR identity audit (2026-11-18):** 350 checked; 322 exact algorithmic identity matches in the neutral university directory, 18 candidate matches and 10 with no confident match. This is NOT official stationery verification, and none of the university-brand letterheads may be published without appropriate authorization. The public directory supports 350 neutral draft selections: 322 exact ROR matches, 21 source-matched candidates, and 7 additional institutions identified through official websites. This does not grant rights to reproduce university-issued stationery.

The file `priority-10-countries.json` is a **research queue** and is **not an official university ranking or a verified letterhead library**. Priority numbers represent research order only. School names, current institution status, and relevant institutional permissions must be checked before publication.

## Existing Nigeria pattern retained

1. Research from the institution's official website and an independent institution registry / accreditation list.
2. Record the actual institution name, acronym, physical address, official domain, logo URL, colors, optional motto, and source URLs.
3. Obtain explicit institutional authorization for reproducing official stationery. A logo and a university page **do not** authorize Providia to issue official correspondence. Unapproved records must remain research-only; a separately implemented neutral, clearly labeled student-draft format may be offered without imitating university-issued stationery.
4. Add records to `docs/research/letterheads-global/verified/<country>.json` with human reviewer and date.
5. Run `node scripts/build-letterheads-global.mjs`, which validates records and generates `src/data/letterheads-global.ts`.
6. Run full project checks; visually test desktop/mobile/print plus broken-logo fallback.
7. Publish only after source, logo and university identity checks, relevant legal approval and user-flow QA.

## Required verified JSON record example (illustrative fields, not a verified institution)

```json
{
  "id": "us-example-university",
  "country": "US",
  "institution": "Example University",
  "shortName": "EU",
  "officialWebsite": "https://example.edu",
  "sources": ["https://example.edu/about", "https://accreditor.example/registry/example"],
  "addressLines": ["Example City, United States"],
  "colors": {"primary": "#123456", "accent": "#987654"},
  "crest": {"kind": "shield", "monogram": "EU"},
  "layout": "centered",
  "stationeryAuthorization": "approved",
  "authorizationEvidenceUrl": "https://example.edu/authorized-use",
  "reviewedBy": "reviewer-id",
  "reviewedAt": "2026-11-18"
}
```

The above example must **never** be added as a real institution. Explicit written authorization for official stationery reproduction is a required publishing gate; an ordinary public branding page is insufficient. The build tool checks the structure but cannot independently validate external sources, logo licensing, or whether an accreditor is legitimate. Those remain mandatory editorial checks.

## Acceptance criteria

- Exactly 35 shortlisted candidates per country, 350 total; duplicates and inaccurate entities corrected in research.
- Only independently reviewed schools move into the generated global catalog.
- Existing Nigerian institutions and custom Supabase overrides continue working.
- Free/Plus access rules, admin additions, letter printing and search remain unchanged.
- No false suggestion that a student draft has institutional authorization.
