# Requirements Matrix (summary)

> Human-readable summary of `design/requirements-matrix.json`, which encodes the **Requirements Matrix** board (`design/canvas/Matrix.dc.html`). The JSON is the source; regenerate this file if it changes. As of **24 Sep 2026** · **46 sources** · 2 flagged promotional/media.

What applicants need, by the country where they studied (origin) and education level. Origin decides the exam and results questions in onboarding. The destination decides English, funds, statements and references, and those only appear inside an application. Anything we could not confirm from an official page says verify and is never shown to users as fact.

This is **research data**. It names real exams, bodies and schemes because it describes requirements. It is never used as opportunity data, and every opportunity in the demo is fictional (`src/data/opportunities.ts`).

## How this drives onboarding

1. Country (from IP, confirmed) + education level pick one matrix row.
2. Only that row's exam & results questions are asked, one per screen. Nigeria UG: WAEC/NECO → JAMB → (if in uni) CGPA → ID.
3. Every exam field has Enter manually. Uploads are optional until an application needs the file.
4. Destination columns (English, funds, statements, references) are deferred to the Application Workspace, where the chosen scholarship defines them.
5. Cells marked verify show "Check the official page" to users, with the official link, until an editor confirms.

Code: `src/data/matrix.ts` → `onboardingPlan(country, level)` (one plan per origin row: "UG" rows serve secondary leavers and undergraduates, "PG" rows serve postgraduates) and `USUALLY_NEED` (the country hub "what you'll usually need" block).

## Verify handling

- The badge reads **"Check the official page"**.
- A cell or requirement marked verify is never shown to users as fact.
- Show the "Check the official page" badge with the official link next to the item.
- An editor confirms the item against an official source before the badge is removed.
- Store raw CGPA + scale, never a converted class; any conversion is labelled "a guide".

In `src/data/types.ts`, `Requirement.status: "verify"` and `PlanStep.verify` carry this flag through to the UI.

## Columns

| Key | Column | Decided by |
| --- | --- | --- |
| `nationalExams` | National exams & results | origin |
| `tests` | Tests | destination |
| `englishProof` | English proof | destination |
| `credentialEvaluation` | Credential evaluation | destination |
| `proofOfFunds` | Proof of funds (visa) | destination |
| `cvStatement` | CV / statement | destination |
| `recLetters` | Rec. letters | destination |
| `enterManually` | Enter manually | origin |

"Set by destination" means the chosen scholarship defines it inside the Application Workspace.

## By origin

Citations in [brackets] refer to the numbered sources below.

### Nigeria (NG)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | WASSCE / NECO (5 credits incl. English & Maths) + JAMB UTME; 2026 university minimum 150. Grades A1–F9 **(verify: Grades A1–F9)** [39] | Degree class + CGPA on 5.0 scale. Conversions differ: Sheffield 4.5 = First, 3.5 = 2:1; UBC asks 4/5 [23, 33] |
| Tests | SAT for US undergrad [28] | GRE / GMAT where the programme asks |
| English proof | Not UK-exempt; some UK unis accept WASSCE English C6+ in place of IELTS (e.g. Sheffield) [20, 23] | As above |
| Credential evaluation | WES verifies via WAEC digital platform [25] | WES — records sent by institution; HND not accepted by UBC [24, 33] |
| Proof of funds (visa) | Set by destination | Set by destination |
| CV / statement | Set by destination | CV + statement of purpose |
| Rec. letters | Set by destination | 2–3 (per scheme) |
| Enter manually | Exam no., sitting year, subject grades, JAMB reg no. & score | CGPA, scale, class, graduation year |

### Ghana (GH)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | WASSCE; WAEC Ghana e-results & verification portal; certificate ~6 months after results. A1–F9 **(verify: A1–F9)** [40] | Degree class; UBC min. Second Class Upper or 70% [33] |
| Tests | SAT (US) | GRE / GMAT if required |
| English proof | Not UK-exempt [20] | As above |
| Credential evaluation | WES [24] | WES / UK ENIC |
| Proof of funds (visa) | Set by destination | Set by destination |
| CV / statement | Set by destination | CV + SOP |
| Rec. letters | Set by destination | 2–3 |
| Enter manually | Index no., year, grades | Class / CGPA |

### Kenya (KE)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | KCSE, result slips issued via school; A–E grades, mean grade; C+ university entry **(verify: A–E grades, mean grade; C+ university entry)** [41] | Class; UBC min. Second Class Upper or 70% [33] |
| Tests | SAT (US) | GRE if required |
| English proof | Not UK-exempt [20] | As above |
| Credential evaluation | WES | WES |
| Proof of funds (visa) | Set by destination | Set by destination |
| CV / statement | Set by destination | CV + SOP |
| Rec. letters | Set by destination | 2–3 |
| Enter manually | Index no., mean grade | Class / % |

### South Africa (ZA)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | NSC (matric). Bachelor's pass: level 4 (50–59%)+ in 4 subjects, ≥30% in language of teaching. Levels 1–7 [42] | % / distinction; UBC min. Second Class Upper or 70% [33] |
| Tests | SAT (US) | GRE if required |
| English proof | Not UK-exempt [20] | As above |
| Credential evaluation | WES | WES |
| Proof of funds (visa) | Set by destination | Set by destination |
| CV / statement | Set by destination | CV + SOP |
| Rec. letters | Set by destination | 2–3 |
| Enter manually | Exam no., level per subject | % average |

### India (IN)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | Class 12 board (CBSE / ISC / state) + CUET-UG; JEE / NEET via NTA **(verify: JEE / NEET via NTA)** [43] | % or CGPA /10; UBC min. First Class (65%) or 8/10 [33] |
| Tests | SAT (US) | GRE / GMAT |
| English proof | Not UK-exempt [20] | As above |
| Credential evaluation | APS certificate required for Germany [15] | WES; APS for Germany [15] |
| Proof of funds (visa) | Set by destination | Set by destination |
| CV / statement | Set by destination | CV + SOP |
| Rec. letters | Set by destination | 2–3 |
| Enter manually | Roll no., % | CGPA /10, % |

### UK (GB)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | A-levels (A*–E); grades self-entered in UCAS [17] | Degree class (1st, 2:1, 2:2) |
| Tests | None | GMAT for some courses |
| English proof | SELT at CEFR B2 or university's own assessment; 18 nationalities exempt [20, 21] | As above |
| Credential evaluation | UK ENIC Statement of Comparability [22] | UK ENIC [22] |
| Proof of funds (visa) | £1,529/mo London, £1,171/mo elsewhere, up to 9 months, held 28 days [19] | As UG [19] |
| CV / statement | Personal statement as 3 questions from 2026 entry [17, 18] | CV + personal statement |
| Rec. letters | 1 (UCAS) [17] | Usually 2; Chevening 2; Commonwealth ≥2; Gates 2+1 **(verify: Usually 2)** [1, 3, 5] |
| Enter manually | Qualifications & grades | Class |

### USA (US)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | High-school diploma + SAT (1600 scale) or ACT; GPA /4.0 [28] | GPA |
| Tests | SAT / ACT where required | GRE / GMAT per programme [29] |
| English proof | TOEFL / IELTS / DET, set by each school [45] | As above |
| Credential evaluation | WES / ECE course-by-course [24] | WES |
| Proof of funds (visa) | Form I-20; consular officer may ask for proof [26] | I-20 [26] |
| CV / statement | Common App essay | CV + SOP |
| Rec. letters | 1 counselor + 1–2 teachers; e.g. Georgia Tech up to 3, optional [27] | 3 typical; Fulbright 3 **(verify: 3 typical)** [4] |
| Enter manually | GPA, test scores | GPA, GRE |

### Canada (CA)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | Provincial diploma, e.g. OSSD **(verify: Provincial diploma, e.g. OSSD)** | GPA / % |
| Tests | Rarely | GRE for some programmes |
| English proof | IELTS / TOEFL / DET | As above |
| Credential evaluation | WES [24] | WES |
| Proof of funds (visa) | CA$23,448/yr living costs from 1 Sep 2026 + acceptance letter & PAL/TAL [30, 31] | As above |
| CV / statement | Letter of explanation recommended [31] | CV + SOP |
| Rec. letters | 0–1 **(verify: 0–1)** | UBC ≥2, range 2–4; Vanier (2) replaced by CGRS-D [8, 9, 32] |
| Enter manually | % | GPA |

### Germany (DE)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | Abitur, 1.0–4.0 (1.0 best) **(verify: Abitur, 1.0–4.0 (1.0 best))** | 1.0–4.0; UBC asks "Gut" [33] |
| Tests | — | GRE rarely |
| English proof | German or English certificate by course | Certificate ≤2 years old (DAAD) [7] |
| Credential evaluation | uni-assist; APS for China, India, Vietnam; anabin H+ ratings [15, 16] | As UG |
| Proof of funds (visa) | Blocked account €11,904/yr (2024); 2026 figure **(verify: 2026 figure)** [34, 35] | As UG |
| CV / statement | Motivation letter | DAAD: CV ≤3 pages + motivation letter 1–3 pages [7] |
| Rec. letters | — | DAAD: 1, hand-signed [7] |
| Enter manually | Final grade | Grade |

### Australia (AU)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | ATAR rank 0.00–99.95 [37] | GPA /7 **(verify: GPA /7)** |
| Tests | — | — |
| English proof | IELTS / TOEFL / PTE [10] | As above |
| Credential evaluation | University's own assessment | — |
| Proof of funds (visa) | AU$24,505 (official, Oct 2023); AU$29,710 seen only on agency sites **(verify: AU$29,710 seen only on agency sites)** [36, 46] | As above |
| CV / statement | GS statement **(verify: GS statement)** | CV (Australia Awards) [10] |
| Rec. letters | — | Australia Awards: 2 (employer + academic) [10] |
| Enter manually | ATAR | GPA |

### China (CSC) (CN)

| | Undergraduate (UG) | Postgraduate (PG) |
| --- | --- | --- |
| National exams & results | Gaokao for domestic; international UG: CSCA from 2026/27, mandatory 2028 [14, 44] | % / GPA /4; UBC B+ = 85% (80% for 211 unis) [33] |
| Tests | CSCA [13, 14] | — |
| English proof | HSK or English by programme | HSK 4 for Chinese-taught [12, 13] |
| Credential evaluation | Notarised copies of diploma & transcripts + translation; legalisation **(verify: legalisation)** [12, 13] | As UG |
| Proof of funds (visa) | Scholarship | Scholarship |
| CV / statement | Study plan ≥200 words [12] | Study plan ≥1,000 words [12] |
| Rec. letters | 1 teacher [13] | 2 from professors / assoc. professors [12, 13] |
| Enter manually | Passport no., grades | As UG |

## Corrections to the seed brief

- UK undergrad has 1 reference in UCAS, not two. Two applies to Chevening; Commonwealth asks ≥2. [17, 1, 3]
- Chevening letters come later: apply with referee names; letters upload only if invited to interview. [1]
- Canada / Australia are not "usually one": Australia Awards 2, UBC grad ≥2. DAAD is the one-letter scheme. [10, 32, 7]
- Vanier is discontinued, replaced by CGRS-D (open to international students). [8, 9]
- CSC: 1 letter for UG, 2 from professors for PG. Sources say notarised; legalisation not confirmed. **(verify)** [13]
- Store raw CGPA + scale, never a converted class: 2:1 cut-offs differ by university. [23, 33]
- Duolingo is not a UK SELT; the media source overstates it. [21, 45]

## Still to verify

- WAEC / NECO A1–F9 scales; NUC class boundaries (secondary source only [38])
- KCSE grades and C+ entry grade
- Ghana and Kenya class-of-degree scales
- JEE / NEET details
- Australian GPA /7 and GS statement
- campuschina.org was unreachable during research
- CSC transcript legalisation
- Germany blocked-account figure for 2026
- Australia's current financial-capacity figure
- Referee counts: Commonwealth PhD, CGRS-D, Fulbright Foreign Student Program
- Typical US / Canadian PG reference counts
- Abitur and OSSD details; WES rules for WAEC/NECO scratch cards

## Sources

Sources — full URLs are in the research notes delivered with this canvas.

1. chevening.org/resource-hub/guidance/references
2. chevening.org/resource-hub/guidance/eligibility
3. cscuk.fcdo.gov.uk/scholarships/commonwealth-masters-scholarships
4. us.fulbrightonline.org/applicants/application-components/academic
5. gatescambridge.org/apply/how-to-apply
6. rhodeshouse.ox.ac.uk — scholars guide 24-25 (PDF)
7. daad.de scholarship database (PDF, detail 50026200)
8. vanier.gc.ca — information for referees
9. sgs.utoronto.ca — CGRS-D programme
10. dfat.gov.au — Australia Awards Africa intake info (PDF)
11. mastercardfdn.org/en/frequently-asked-questions
12. english.shanghai.gov.cn — Study in Shanghai FAQ (2026-03-04)
13. admission.blcu.edu.cn — CSC admission (university, not CSC)
14. mn.china-embassy.gov.cn — CSCA notice (2025-10-30)
15. uni-assist.de — glossary: APS
16. anabin.kmk.org — research guide
17. ucas.com — filling your undergraduate application
18. ucas.com — new personal statement for 2026 entry
19. gov.uk/student-visa/money
20. gov.uk/student-visa/knowledge-of-english
21. gov.uk — prove your English with a SELT
22. enic.org.uk — statement of comparability
23. sheffield.ac.uk/international/entry-requirements/nigeria
24. wes.org — required documents for credential evaluation
25. wes.org — relocating from Nigeria
26. travel.state.gov — student visa
27. admission.gatech.edu/first-year/recommendations
28. satsuite.collegeboard.org — 1600 scale
29. ets.org — GRE vs GMAT
30. canada.ca — study permit: financial support
31. canada.ca — study permit: get documents
32. grad.ubc.ca — reference letters
33. grad.ubc.ca/country/{nigeria, ghana, kenya, …}
34. daad.de — finances
35. auswaertiges-amt.de — visa FAQ financing
36. studyaustralia.gov.au — financial capacity change
37. uac.edu.au — ATAR
38. Wikipedia — grading in Nigeria (secondary)
39. jamb.gov.ng
40. waecgh.org/faq
41. knec.ac.ke — KCSE
42. education.gov.za — NSC FAQs
43. cuet.nta.nic.in
44. english.www.gov.cn — Gaokao 2026
45. timeshighereducation.com — DET (media, flagged)
46. beyondhorizons.com.au (agency, promotional — flagged)
