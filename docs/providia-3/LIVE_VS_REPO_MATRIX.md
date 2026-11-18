# Live versus repository matrix

| Surface | Observed truth | State / next proof |
|---|---|---|
| `/` | Production loads with navigation, search, trust, countries, and CTA | Public smoke PASS |
| `/scholarships` | Production title and H1 render; browse surface is live | Public route PASS; catalogue freshness/coverage audit remains |
| `/opportunities` | Production H1 is “Funding opportunities” | Public route PASS; data parity remains |
| `/learn` | Production H1 is “Learn a skill, then show what you can do” | Public route PASS; paid Paths proof remains |
| `/careers` | Production H1 is “Career roles and the skills each one asks for” | Public route PASS; inventory and matching proof remain |
| `/today` | Production truthfully reports no new checks, changes, or imminent closes on 18 Nov 2026 | Route PASS; empty-state usefulness needs validation |
| `/pricing` | Production H1 is “Free finds. Plus helps you win.” | Public route PASS; checkout/entitlement/refund proof remains |
| `/login`, `/signup` | Production renders auth surfaces with `noindex,nofollow` | Robots boundary PASS; authenticated journey audit remains |
| `/app/explore` | PR #33 merged runtime catalogue work | Not accepted: live authenticated parity unproven |
| `/app/applications` | CI artifact rendered 17% readiness as 1700% | Defect fixed on M00 branch; exact-head acceptance pending |
| Application Passport | Component existed without a canonical route | New `/app/application-passport` plus navigation contract on M00 branch |
| Opportunity Passport | `/app/passport` renders shareable counts | Keep separate from private Application Passport |
| Payments/Plus | Code exists | Paystack, webhook, refund, entitlement proof pending |
| MCP | Code exists | Live-catalogue and real-client proof pending |
| Ambassador OS | Draft PR #31 | Not live; external acceptance pending |
