# Providia — Search acquisition sprint implementation (weeks 1–4 accelerated)

Release scope: ten country hubs, five scholarship-specific reference requirement pages, a central reference-preparation hub, free working tool, and fifty school preparation profiles (five per country). This is one implementation sprint; organic traffic results, backlinks, and observed four-week trends **cannot** be marked delivered in advance.

## Week 1 — platform and lead-value assets
- Public /recommendation-letters, /tools/scholarship-recommendation-letter and 10 country hubs, all canonical and linked from public navigation.
- Free client-side request email and referee evidence brief; clipboard and browser print/PDF. No sign-in before receiving basic value, no private document details transmitted to analytics.
- Existing Nigeria letterhead workflow preserved. Unapproved international university stationery intentionally not reproduced.
- First-party events: seo_reference_mode, seo_reference_copy, seo_reference_print, seo_reference_signup_click.
- Scholarship requirement pages cite official sources and distinguish direct referee portal, DAAD forms, Fulbright ETA forms and actual letters.

## Week 2 — indexed university pilot and programme requirements
- 50 targeted institution profiles built and published at canonical URLs. 10 featured, ROR-exact profiles indexable and included in the canonical core sitemap.
- 40 additional profiles available to users with noindex until school-specific editorial information, original tools and usefulness have been reviewed; not placed in the sitemap. This is a deliberate anti-scaled-content guardrail.
- 5 scholarship-specific guides: Chevening, Fulbright U.S. Study/Research, Fulbright U.S. ETA, DAAD, Erasmus Mundus. Their rules and links must be rechecked when scholarship calls change.
- All 10 country hubs contain jurisdiction-specific contextual guidance and high-utility links.

## Week 3 — discovery and ethical distribution
- New hub linked from public navigation, footer and existing guides. Country hubs link to institution profiles and the tool; school pages link back to country pages.
- Public discovery sitemap includes only indexable pages; do not set fabricated lastmod values or auto-list the 40 noindex profiles.
- Community distribution kit below. **No external backlink, university endorsement, campaign send or actual referral is claimed without evidence.**
- Distribution targets by fit: career/advising offices, scholarship clubs, campus ambassadors, education communities and student organisations.
- Sharing UTM example for an external ambassador campaign: /recommendation-letters?utm_source=ambassador&utm_medium=community&utm_campaign=referee-readiness. Do not overwrite a visitor's source on internal CTA links.

## Week 4 — measurement and optimization
- Protected dashboard /admin/recommendation-seo and /api/admin/recommendation-seo?days=7|30|90 shows first-party session funnel (visited resource → tool used → signup link clicked → signup page observed → signed-in observed). These are directional counts, not guaranteed unique registrations.
- Report suppresses landing pages with fewer than 5 observed sessions and caps its query to 10,000 events. It does not expose private student input or identifiers.
- Google Search Console impressions, keywords, indexed URLs and CTR still require the actual property connection. A paused connector subscription does not prove any search KPI.
- Decide whether to index more of the 40 profiles from original value, confirmed facts, coverage quality and real search interest. **Do not** index them merely to hit an arbitrary page count.

## Distribution templates — review and tailor before sending
1. Academic adviser: “We built a free, no-account-required referee request and evidence brief for scholarship applicants. It does not issue official university stationery or write confidential references. Could you review whether this would help students preparing their applications? [link]”
2. Student community leader: “Students applying for scholarships can check Chevening, Fulbright, DAAD and Erasmus Mundus reference formats and prepare a request to their lecturer or supervisor here: [link]. The free tool works without registration.”
3. Campus ambassador: “Share the official requirement guide that actually matches the scholarship, not a generic template. If students find it useful, add your tracked campaign URL to a relevant scholarship-help post; do not claim university affiliation.”

## Editorial and release gates
- No impersonation: the university identity record is informational, not proof of institutional cooperation; all generated notes are clearly labelled unofficial.
- Program requirements are scholarship- and cycle-specific; confirm from cited provider sources.
- Country content must remain differentiated, with evidence and genuinely useful tool interactions. Avoid doorway pages and scaled content abuse (Google Search Central).
- Confirm HTTP 200, canonical tags, robots/noindex scope, sitemap uniqueness, mobile and desktop layouts, PDF print output and production readiness.
- Verify Search Console indexing after deployment and record actual outcomes, never projections as facts.

## KPIs (no invented baseline)
- Google Search Console: impressions, queries, CTR, indexed URL coverage, country.
- First-party: landing sessions, tool uses, signup CTA clicks, visited signup, signed-in observed.
- Business: verified new registrations, saved opportunities, completed applications, paid Plus. Integrate a confirmed signup attribution join only after a reliable identity mapping is approved.

## Free reference sources (checked for this release)
- Chevening reference format and stationery: https://www.chevening.org/resource-hub/guidance/references/
- Fulbright U.S. Student Study/Research: https://us.fulbrightonline.org/applicants/application-components/academic
- Fulbright U.S. Student ETA: https://us.fulbrightonline.org/applicants/application-components/eta
- DAAD Master's study scholarship call: https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database?detail=50026200
- Erasmus Mundus overview: https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters
- Google scaled-content spam policy: https://developers.google.com/search/docs/essentials/spam-policies
