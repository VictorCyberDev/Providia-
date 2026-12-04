# PlantHealth offline rendered-detail replay, 4 December 2026

Source: exact draft `10f03dacb25180b9b68d4532436c28607be1b205`. Fixtures are synthetic and no provider was contacted for this check. This goes beyond text-grep checks but does not run the Next.js route, metadata middleware, real runtime catalogue or hosted browser.

The exact `RuntimeOpportunityArticle.tsx`, `ScholarshipPageActions.tsx`, `CanonicalScholarshipShare.tsx` and `DeadlineChip.tsx` were transpiled and server-rendered together with production-lockfile React/React DOM 19.2.8 and TypeScript 5.9.3. Stubs: Next Link becomes an anchor, icons, Badge shell, known Gregorian countdown, country presentation, public canonical path, signed-out store/hooks and saved-intent integration. Analytics, client-store event reads and saved-intent callbacks throw if accidentally used during render. This is not a tracking test; no click or navigation occurred.

| Case | Result |
| --- | --- |
| December 31, public note “31 December at 23:59 CET”, pilot off | 23:59 CET appears in the deadline and FAQ, no manufactured hour elsewhere. |
| December 31, no note, pilot on | Civil date is shown; no midnight/hour/time zone invented. Pilot readiness is separate from provider access. |
| No verified cutoff, pilot off | “Check the official call” appears instead of any invented date/time. |

Each case rendered one H1, three untracked native `/signup` links for optional free readiness, three plain exact sponsor HTTPS intake anchors with `target="_blank"` and `noopener noreferrer`, no query or login gate, no script output, and explicit account-free supplier and fee caveats. The native share disclosure renders the fixture's canonical public URL without an account. A fourth negative control confirmed that an extra machine-only timestamp does not surface a human cutoff if the reviewed public `deadlineNote` is absent. The exact runtime mapper only forwards `deadlineNote` for deadline text; machine-only cutoff evidence must not be mistaken for approved visible wording.

To reproduce, fetch the four named files at the exact SHA, transpile them as CommonJS with `react-jsx` using the pinned TypeScript, link using dependency stubs described above, call React DOM `renderToStaticMarkup` for the three cases, and assert each href/anchor rel, heading count, visible fee caveats and public timing boundary. The existing real Playwright spec remains the required entry-point test on a disposable runtime-catalogue fixture using `REQUIRE_RUNTIME_SCHOLARSHIP=1`; no stage fixture or hosted catalogue was used. Local Chromium wrapper could not launch (missing Chromium executable). No index submission, live changes, matching real award importer, observed conversion or scholarship publication is implied.

For the live award correction, [the official cutoff and intake evidence](https://github.com/VictorCyberDev/Providia-/blob/0dffd3994b9bc2ef1e4d09dc50b9199e73872cf3/docs/qa/seo-planthealth-runtime-contract-20261204.md) must be rechecked and reviewed separately. Keep sponsor programme information as well as the verified explicit first-call intake: no automated edit or publication.
