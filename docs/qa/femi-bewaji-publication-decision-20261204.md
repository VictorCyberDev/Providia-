# Femi Bewaji Cohort 1 publication decision

**Recommendation: hold production; shortlist for a single-award staging review.** This is an evidence and owner decision file, not an import, source seal, approval, or runnable payload. Keep it out of content feeds, collector and production.

## Evidence observed December 4, 2026 UTC

- [Sponsor programme index](https://femibewajifoundation.org/programs) shows the undergraduate cohort is accepting applications; the separate Osun Pathway programme is still forthcoming. An observed open status does not establish an opening date.
- [Official undergraduate details](https://www.femibewajifoundation.org/programs/undergraduate) give **8 January 2027** without a closing hour or time zone. The Foundation lists twelve places and up to **₦350,000 per year**, payable to the university for tuition and compulsory levies. Two sessions are possible; year two depends on continued qualifying performance. Not a blanket full ride; accommodation, books, feeding and personal costs are excluded.
- [Official application](https://www.femibewajifoundation.org/apply) was legible via the public web reader. Only the blank first section was inspected; no fields populated, no Continue, no late sections, no submission or acknowledgement tested. FAQ says no application, interview or award fee. It confirms no first-year applicants, at least one completed academic session and a recorded CGPA, the accepted application documents, and that other funding covering different costs must be disclosed.
- Independent ordinary HTTPS GET from this cloud computer to the exact official programme route returned **403**, not bytes suitable for a fresh authenticated observation. Do not infer a provider outage or pull archived bytes through an alternative access route to satisfy a current seal. This does not negate independently readable sponsor copy. No path override, retries, bypass or contact used.
- Prior [official-byte archive and disposable replay](https://github.com/VictorCyberDev/Providia-/actions/runs/47181359199/job/144521216131) at `d0f32a70a8dddc1e6970bcc6e96478ced82b9bf6` was December 3, not a same-day production seal; [prior fixture preview](https://github.com/VictorCyberDev/Providia-/actions/runs/47191767717) at `2d670140d812d28daada3d1942e16ffeb0729235` verified the synthetic public article after approval only in disposable staging. Neither was deployed.
- Read-only production alias check on Dec 4 matched **zero** for Bewaji/Fembol/Femi Bewaji across 327 collector, 328 programmes, 328 cycles, 291 providers and 291 sources. Commonwealth positive controls returned actual hits in all five surfaces. This is not full inventory synchronization or future uniqueness; recheck exact source, slug, programme/cycle and title in the authorized release transaction. Earlier [full historical decision](https://github.com/VictorCyberDev/Providia-/blob/eaa4adb190fe42b5c1919d5bfc8cbd48269664bb/docs/qa/femi-bewaji-2027-review.md) screened 24 research batches.

## Precise technical decision

1. [Current runtime](https://github.com/VictorCyberDev/Providia-/blob/b62d372e0832b8d6e5e9c30f50f7df956c8e236c/src/data/runtime.ts) accepts a date-only deadline without an opening date. It only maps `opens` when supplied. The collector runtime public read filters on the outer DB live status; a nested `review-only` label is not a visibility safeguard. The ordinary legacy renderer uses the official programme link, not a guaranteed direct application button; the separate official route must remain in evidence or in the canonical publisher’s field.
2. [M3 required-facts/source-health gate](https://github.com/VictorCyberDev/Providia-/blob/b62d372e0832b8d6e5e9c30f50f7df956c8e236c/supabase/migrations/0033_m3_fail_closed_required_facts_and_source_health.sql) is installed, independently verified through the private function catalog. It requires opening-date proof where an opening date is populated and application-link proof when populated, alongside the minimum required facts. This does not itself authorize a publication path.
3. The separate [proposed sealed promotion SQL](https://github.com/VictorCyberDev/Providia-/blob/d0f32a70a8dddc1e6970bcc6e96478ced82b9bf6/scripts/scholarship-sealed-intake-production-draft.sql) explicitly rejects null `record.opens` and requires exact same-day authenticated review and source byte evidence. Production schema inspection verified its private sealed revision table is absent. Its rollback-only proof is not a release method. Do not use a first-seen, sponsor index date, stale search snippet, or deadline as an opening date, and do not bypass through bulk content defaults.
4. **Next owner decision:** In a separate non-production database, authorize evaluating a documented open-through-deadline path that represents observed open state separately from unknown opening day, or leave the stricter sealed policy unchanged and wait until the sponsor publishes an opening date. The first option needs an expressly approved staging contract change, fresh source observations from an authorized normally reachable path, exact current canonical reconciliation, authorized fixture-free review and proof of anonymous non-visibility before promotion. It does not authorize a live change. Even if an opening date appears, fresh source and explicit next release authorization remain required. Neither option calls for contacting applicants, uploading documents or weakening public approval gates.

## Minimum editorial fields (not executable)

```json
{
  "reviewOnly": true,
  "executionAllowed": false,
  "releaseStatus": "unapproved",
  "observedOn": "2026-12-04",
  "observedStatus": "open per official programs index via web reader",
  "openingDate": null,
  "closingHour": null,
  "closingTimeZone": null,
  "currentAuthenticatedByteSeal": null,
  "record": {
    "status": "review-only",
    "slug": "femi-bewaji-undergraduate-2027",
    "title": "Femi Bewaji Undergraduate Scholarship 2027: Cohort 1",
    "provider": "Femi Bewaji Foundation",
    "type": "scholarship",
    "hostCountry": "NG",
    "eligibleCountries": [
      "NG"
    ],
    "levels": [
      "undergraduate"
    ],
    "fields": [
      "any"
    ],
    "funding": "partial",
    "amountText": "Up to ₦350,000 per year for tuition and compulsory fees",
    "feeNote": "The Foundation states that there is no application, interview or award fee.",
    "deadline": "2027-01-08",
    "deadlineNote": "8 January 2027; the closing hour and time zone are not published.",
    "officialUrl": "https://www.femibewajifoundation.org/programs/undergraduate",
    "applicationUrl": "https://www.femibewajifoundation.org/apply",
    "eligibilityNote": "Nigerian citizens resident in Nigeria, ages 15–24, enrolled in a Nigerian public university with at least one completed academic session and a CGPA on record. Minimum 3.0/4.0 or Foundation-accepted equivalent; document financial hardship. No duplicate scholarship for the same expenses.",
    "requirements": [
      {
        "doc": "waec",
        "label": "WAEC/NECO result",
        "status": "confirmed"
      },
      {
        "doc": "transcript",
        "label": "Last two semesters’ results or unofficial transcript",
        "status": "confirmed"
      },
      {
        "doc": "proof-of-funds",
        "label": "Foundation-accepted proof of hardship; submit to sponsor only",
        "status": "confirmed"
      }
    ]
  }
}
```
