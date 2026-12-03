# Providia scholarship collision audit — 3 December 2026

The delivered 300 is a historical discovery tally, not 300 newly published or approved awards. Zero new awards were published by this check. Do not add duplicates to meet the target.

## Counted rows to remove or treat as refreshes

| Counted batch / row | Official cycle | Existing editorial source | Disposition |
| --- | --- | --- | --- |
| Scandinavia & Benelux CSV, index 4 | Radboud Scholarship Programme 2027/28; 31 January 23:59 CET | `radboud-scholarship-programme-2027.json` | Exact existing cycle. Correct the stale award-count wording separately, state €2,771 is provisional, and distinguish €100 fee under September admission policy, January initial submission and February completion. |
| Middle East & Africa markdown, counted table | KAUST Graduate Fellowship, Fall 2027 January round | `kaust-fellowship-fall-2027.json` | Exact existing cycle. Provider labels early January date tentative; do not infer an hour. |
| UK and Europe CSV, index 11 | EPFL Master Excellence Fellowship, external December 15 round | `epfl-excellence-fellowships-2027.json` | Exact existing cycle; stop duplicate publication. |
| Initial worldwide CSV, index 25 | University of Queensland Graduate Research School Scholarship, 25 January 2027 Round 1 | `uq-graduate-research-school-scholarship-2027.json` | Same programme, distinct official round from published-source October 19 closed round. Treat as canonical programme refresh/new cycle, not new programme; do not publish duplicates. |

Thus at most 297 potentially-new cycle candidates remain, or 296 if requiring a wholly new programme and excluding the UQ refresh. These are upper bounds, not publication signoff. The source index separately identifies one historical February cutoff outside a strictly December/January selection; inspect that row under the applied deadline scope.

## Verification method and limitations

- Read all 24 source batches referenced by the supplied 300 index, including held/excluded rows as comparisons only. Checked every eligible row surfaced by machine extraction against the exact known production commit `abfd04908cbb0bb26f54f30a75e99648efdb21ee`: 87 bundled source JSONs and 56 generated runtime records (strict subset).
- Compared normalized canonical links and titles without treating generic shared portals as proof of duplication. For database identity read only catalogue links/titles/cutoffs: 328 cycles, 327 collector records, 328 programmes, 291 source rows, zero legacy opportunities at check time.
- No additional counted exact name/URL collisions in the DB sweep. Seven selected conservative fuzzy matches were different award/host/consortium identities. The Jan 25 UQ official calendar conclusively distinguishes the new round from the prior Oct 19 international round. India shared central scholarship portal URLs require exact scheme-level verification rather than being mechanically merged.
- Exact cycle matches above are existing editorial catalogue records. Generated runtime data at the known commit marks the three distinct records unverified; the DB had no named match for those identities. Source status alone does not prove a page is live.
- For University of Alberta, two publicly listed programme-specific portal subrecords share one awards route and must count once. The official admission calendar defines the Jan 10 cutoff as 23:59 Mountain Time (Jan 11 06:59 UTC). Provider-linked Awards Hub permits browsing of these public descriptions, but submission requires CCID; no registration or submission was attempted. Award amount and time were verified against university admissions pages through public indexed sources; raw archived bytes are restricted to the three Awards Hub responses.

Official sources: [Radboud award](https://www.ru.nl/en/education/scholarships/radboud-scholarship-programme), [KAUST calendar](https://admissions.kaust.edu.sa/how-to-apply/admission-timelines), [EPFL fellowship route](https://www.epfl.ch/education/master/master-excellence-fellowships/how-to-apply/), [UQ official application rounds](https://scholarships.uq.edu.au/scholarship/graduate-school-scholarships-uqgss-%E2%80%93-includes-rtp), [Alberta calendar](https://www.ualberta.ca/en/admissions/how-to-apply/dates-deadlines/index.html), [Alberta award route](https://alberta.academicworks.ca/).
