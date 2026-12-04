# Staging review packet: KNUST WACH and AMIU Kenneth Cholerton

**Do not import or publish.** The embedded JSON is a non-executable editorial handoff, not an import file, approval, seal, staged DB row or hosted staging result. Keep it out of `content/opportunities/`, collector tables and API data feeds. The `review-only` marker is not a public safety boundary: the current runtime normalizer excludes specific closed states, and the collector query selects outer `status=live`. This packet is kept out of both entirely.

[Primary decision history and duplicate-screen evidence](https://github.com/VictorCyberDev/Providia-/blob/5e1b9e56d932bac4cc177bb1a8acfdecfce74d47/docs/qa/ghana-kenya-scholarships-20261204.md).

## Actual contracts and next gate

- **Dates and record fields.** The packet follows names and article structure in the [runtime normalizer](https://github.com/VictorCyberDev/Providia-/blob/8a374b983975dd331ba7c1a9937f32cf5efc3bcc/src/data/runtime.ts). Both the record and canonical cycle carry a date-only deadline. Exact precision goes in the deadline note and evidence: KNUST publishes 23:59 GMT; AMIU only publishes 11 December, so no hour or timezone was invented. November publication dates do not prove precise opening dates.
- **KNUST:** One programme, two degree routes. Proposed `science` is a broad category; proposed `full` refers to the listed tuition/stipend/research/accommodation coverage, not all expenses, and requires an editorial taxonomy check. Application is email-mediated; no HTTPS submission portal was identified. Do not transform an announcement page into a claimed application URL. Exact deadline and both instructions are preserved.
- **AMIU:** A Higher Diploma is the observed level. Runtime accepts only secondary, undergraduate or postgraduate and rejects a non-career row with none. Avoid false classification: `levels: []` deliberately holds the record until a defensible taxonomy representation is approved. NCK licensure and nursing certificates stay in the application steps, not mislabelled as supported Vault keys. Sponsor-linked Kobo has shown a public Enketo shell only, not a verified blank current intake form. Admission already required before scholarship submission; no sponsor earlier separate deadline or guaranteed new admission timing.
- **Eligibility:** Both arrays are intentionally empty because neither sponsor publishes a citizenship list. Ghana and Kenya are host countries, not eligibility claims. Do not replace the gap with `"any"` or the host code.
- **Release gates:** The installed [M3 required-facts/source-health migration](https://github.com/VictorCyberDev/Providia-/blob/8a374b983975dd331ba7c1a9937f32cf5efc3bcc/supabase/migrations/0033_m3_fail_closed_required_facts_and_source_health.sql) gates verified status, deadline, funding, eligibility, requirements and applicable recorded fields; opening and application facts join minimum required proofs when populated. The separate [sealed-intake review-only SQL](https://github.com/VictorCyberDev/Providia-/blob/d0f32a70a8dddc1e6970bcc6e96478ced82b9bf6/scripts/scholarship-sealed-intake-production-draft.sql) is not installed by migrations and ends in rollback. Its proposed stricter contract additionally requires a supported opening date, HTTPS application URL, non-empty eligibility scope or genuinely evidenced any, supported typed levels, typed canonical identity, same-day exact approval and catalogue reconciliation, and two–four same-day source byte hashes plus matching fact observations. No approval, source digest, exact managed identity or sealed payload exists here. Do not use the bulk script, which defaults new content to live, to bypass those constraints.
- **Executable dependency:** In the designated non-production environment only, resolve missing evidence and accurate data representation, re-observe source bytes and fresh inventory, and have an authorized editor approve the exact supported representation. Only after that use the explicitly approved staging mechanism to check canonical identity, real links, article rendering, deadline text and anonymous non-visibility until authorized publication. A fresh same-day source/sign-off gate remains for any authorized promotion. No import, contact, form submission, or environment write was performed.

## Editorial review payload

```json
{
  "reviewOnly": true,
  "executionAllowed": false,
  "releaseStatus": "unapproved",
  "reviewedOn": "2026-12-04",
  "sourceEvidenceCommit": "5e1b9e56d932bac4cc177bb1a8acfdecfce74d47",
  "records": [
    {
      "stageDisposition": "hold-before-schema-seal",
      "unmapped": {
        "sponsorOpeningDate": null,
        "citizenshipCountries": null,
        "verifiedHttpsSubmissionPortal": null,
        "officialHttpByteDigests": null
      },
      "submissionRoute": {
        "kind": "email-as-listed-by-sponsor",
        "instructionsUrl": "https://www.knust.edu.gh/node/6573",
        "secondaryTrackInstructionsUrl": "https://www.knust.edu.gh/node/6574",
        "contactTested": false
      },
      "deadlinePrecision": {
        "date": "2026-12-20",
        "time": "23:59",
        "zone": "GMT",
        "iso8601": "2026-12-20T23:59:00Z"
      },
      "record": {
        "slug": "knust-wach-climate-health-policy-fellowships-2026",
        "status": "review-only",
        "type": "scholarship",
        "title": "KNUST WACH Climate, Health and Policy Scholarships: MPhil and PhD",
        "shortTitle": "KNUST WACH MPhil and PhD scholarships",
        "provider": "KNUST West Africa Climate Change and Health Science and Policy Consortium",
        "hostCountry": "GH",
        "eligibleCountries": [],
        "levels": [
          "postgraduate"
        ],
        "fields": [
          "science"
        ],
        "funding": "full",
        "summary": "Two- and three-year postgraduate funding at KNUST in Kumasi. Choose the MPhil route if your qualifying degree is a relevant bachelor’s, or the PhD route if it is a relevant master’s.",
        "amountText": "Tuition, stipend, research costs and accommodation; amounts unpublished.",
        "feeNote": "The notices do not state an application fee. This does not verify that all admissions fees are waived.",
        "eligibilityNote": "Relevant recognized bachelor’s (MPhil) or master’s (PhD), or accepted equivalent, and KNUST's normal programme requirements. The calls do not publish a nationality list.",
        "lastVerified": "2026-12-04",
        "deadline": "2026-12-20",
        "deadlineNote": "20 December 2026 at 23:59 GMT (UTC). Both degree routes share this cutoff.",
        "officialUrl": "https://www.knust.edu.gh/node/6573",
        "sources": [
          "https://www.knust.edu.gh/node/6573",
          "https://www.knust.edu.gh/node/6574"
        ],
        "requirements": [
          {
            "doc": "cv",
            "label": "Detailed CV",
            "status": "confirmed"
          },
          {
            "doc": "transcript",
            "label": "Academic transcripts and certificates",
            "status": "confirmed"
          },
          {
            "doc": "research-proposal",
            "label": "Research concept note; use the length in your route’s notice",
            "status": "confirmed"
          }
        ],
        "verification": {
          "officialSource": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://www.knust.edu.gh/node/6573",
            "method": "editorial",
            "evidence": "Two direct KNUST current-cycle calls, dated 25 November 2026."
          },
          "applicationPortal": {
            "status": "unconfirmed",
            "checkedAt": "2026-12-04",
            "source": "https://www.knust.edu.gh/node/6573",
            "method": "editorial",
            "evidence": "The sponsor directs applicants to email a PDF; no public online portal or mailbox delivery was tested."
          },
          "deadline": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://www.knust.edu.gh/node/6573",
            "method": "editorial",
            "evidence": "Both calls specify 20 December 2026 at 23:59 GMT."
          },
          "funding": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://www.knust.edu.gh/node/6573",
            "method": "editorial",
            "evidence": "Four stated covered categories; exact values not published."
          },
          "eligibility": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://www.knust.edu.gh/node/6573",
            "method": "editorial",
            "evidence": "Academic entry and KNUST requirements confirmed for both separately listed routes; nationality scope unspecified."
          },
          "provider": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://www.knust.edu.gh/node/6573",
            "method": "editorial",
            "evidence": "KNUST’s official publication identifies the WACH consortium as scholarship provider."
          }
        },
        "article": {
          "dek": "Compare the two degree routes before you prepare the application. Both share the same deadline, but they use different degree prerequisites and subject lines.",
          "whoFor": [
            "MPhil: bring a relevant bachelor’s degree or accepted equivalent. The programme lasts two years.",
            "PhD: bring a relevant master’s degree or accepted equivalent. The programme lasts three years.",
            "In either route, show relevant research preparation and meet the university’s programme requirements. Do not infer citizenship eligibility from the consortium name."
          ],
          "whatYouGet": "The university lists tuition, a stipend, research costs and accommodation. It does not publish specific amounts or confirm travel support.",
          "howToApply": [
            "Choose the official MPhil or PhD notice and use its instructions for that route.",
            "Prepare one PDF with your CV, academic records, concept note in the stated format, and details for two academic referees.",
            "Use the recipient and subject instructions on the official notice and send no later than 20 December 2026, 23:59 GMT (UTC). Providia does not receive your documents."
          ],
          "tips": "Check the relevant KNUST entry rules first. The scholarship notice does not give an earlier separate admissions cutoff, a start date, or a guarantee of selection.",
          "commonMistake": "Do not send two applications merely because there are two notices. They describe different study levels under the same funding umbrella."
        }
      }
    },
    {
      "stageDisposition": "hold-before-schema-seal",
      "unmapped": {
        "sponsorOpeningDate": null,
        "citizenshipCountries": null,
        "sourceAwardLevel": "Higher Diploma in Oncology & Palliative Nursing",
        "catalogueLevel": null,
        "exactAwardAmount": null,
        "officialHttpByteDigests": null
      },
      "submissionRoute": {
        "kind": "sponsor-linked-online-form",
        "instructionsUrl": "https://amref.ac.ke/scholarships-2/",
        "destination": "https://ee.kobotoolbox.org/x/Ta6oxeyk",
        "observed": "Public Enketo shell via official link; fields and intake state not tested."
      },
      "deadlinePrecision": {
        "date": "2026-12-11",
        "time": null,
        "zone": null,
        "iso8601": null
      },
      "record": {
        "slug": "amref-kenneth-cholerton-oncology-nursing-2026",
        "status": "review-only",
        "type": "scholarship",
        "title": "Amref Kenneth Cholerton Partial Scholarship for Oncology and Palliative Nursing",
        "shortTitle": "Amref Kenneth Cholerton Nursing Scholarship",
        "provider": "Amref International University",
        "hostCountry": "KE",
        "eligibleCountries": [],
        "levels": [],
        "fields": [
          "medicine"
        ],
        "funding": "partial",
        "summary": "Partial Higher Diploma funding for eligible nurses who already hold AMIU admission and a valid Nursing Council of Kenya practising licence.",
        "amountText": "Partial scholarship; amount and percentage not published.",
        "feeNote": "The scholarship notice does not state an application fee. Do not assume AMIU admission or programme fees are waived.",
        "eligibilityNote": "Recognized nursing diploma or bachelor’s; valid Nursing Council of Kenya practising licence; at least two years after registration; already admitted to the named AMIU Higher Diploma. Nationality not stated.",
        "lastVerified": "2026-12-04",
        "deadline": "2026-12-11",
        "deadlineNote": "11 December 2026. No closing hour or time zone is published; do not assume an end-of-day cutoff.",
        "officialUrl": "https://amref.ac.ke/wp-content/uploads/2026/11/KENNETH-CHOLERTON-PARTIAL-SCHOLARSHIP-FOR-HIGHER-DIPLOMA-IN-ONCOLOGY-PALLIATIVE-NURSING.pdf",
        "applicationUrl": "https://ee.kobotoolbox.org/x/Ta6oxeyk",
        "sources": [
          "https://amref.ac.ke/wp-content/uploads/2026/11/KENNETH-CHOLERTON-PARTIAL-SCHOLARSHIP-FOR-HIGHER-DIPLOMA-IN-ONCOLOGY-PALLIATIVE-NURSING.pdf",
          "https://amref.ac.ke/scholarships-2/",
          "https://ee.kobotoolbox.org/x/Ta6oxeyk",
          "https://amref.ac.ke/higher-diploma-in-oncology-with-palliative-care-nursing/"
        ],
        "requirements": [
          {
            "doc": "cv",
            "label": "Current CV",
            "status": "confirmed"
          }
        ],
        "verification": {
          "officialSource": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://amref.ac.ke/wp-content/uploads/2026/11/KENNETH-CHOLERTON-PARTIAL-SCHOLARSHIP-FOR-HIGHER-DIPLOMA-IN-ONCOLOGY-PALLIATIVE-NURSING.pdf",
            "method": "editorial",
            "evidence": "AMIU’s current partial scholarship call identifies the programme and deadline."
          },
          "applicationPortal": {
            "status": "unconfirmed",
            "checkedAt": "2026-12-04",
            "source": "https://ee.kobotoolbox.org/x/Ta6oxeyk",
            "method": "editorial",
            "evidence": "AMIU links the public Enketo route; the form shell was seen but fields and current intake availability were not validated."
          },
          "deadline": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://amref.ac.ke/wp-content/uploads/2026/11/KENNETH-CHOLERTON-PARTIAL-SCHOLARSHIP-FOR-HIGHER-DIPLOMA-IN-ONCOLOGY-PALLIATIVE-NURSING.pdf",
            "method": "editorial",
            "evidence": "11 December 2026 is printed; no hour or timezone is stated."
          },
          "funding": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://amref.ac.ke/wp-content/uploads/2026/11/KENNETH-CHOLERTON-PARTIAL-SCHOLARSHIP-FOR-HIGHER-DIPLOMA-IN-ONCOLOGY-PALLIATIVE-NURSING.pdf",
            "method": "editorial",
            "evidence": "The current call is partial. Amount and percentage are not published."
          },
          "eligibility": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://amref.ac.ke/wp-content/uploads/2026/11/KENNETH-CHOLERTON-PARTIAL-SCHOLARSHIP-FOR-HIGHER-DIPLOMA-IN-ONCOLOGY-PALLIATIVE-NURSING.pdf",
            "method": "editorial",
            "evidence": "AMIU admission is required, as are a nursing qualification, valid licence and two years post-registration."
          },
          "provider": {
            "status": "confirmed",
            "checkedAt": "2026-12-04",
            "source": "https://amref.ac.ke/scholarships-2/",
            "method": "editorial",
            "evidence": "AMIU’s own scholarship index links the call and application route."
          }
        },
        "article": {
          "dek": "Already admitted to AMIU’s Higher Diploma in Oncology and Palliative Nursing? Check the licensing and experience conditions before opening the separate scholarship form.",
          "whoFor": [
            "Nurses with a recognized nursing diploma or bachelor’s degree and a current Nursing Council of Kenya practising licence.",
            "Applicants with at least two years of work experience after Nursing Council of Kenya registration.",
            "Students already admitted to the specified AMIU Higher Diploma. Applying for admission alone does not qualify you to submit the scholarship application."
          ],
          "whatYouGet": "The scholarship is partial. The university does not say how much it awards or which costs it covers, so budget for the unfunded part.",
          "howToApply": [
            "Confirm you already have the appropriate AMIU admission. If not, check the official programme page; no admission turnaround before the funding deadline is promised.",
            "Use the scholarship link on AMIU’s scholarship page. Prepare your nursing qualification records, registration evidence, practising licence and CV.",
            "Use only the official route and meet the 11 December 2026 deadline. The notice gives no exact cutoff time, so submit early rather than waiting until the evening."
          ],
          "tips": "Check that you opened the Kenneth Cholerton partial award form rather than a separately named full nursing scholarship. Only send your documents through the official route.",
          "commonMistake": "The AMIU admissions form and the scholarship form are separate. The scholarship notice does not confirm full tuition or living-cost coverage."
        }
      }
    }
  ]
}
```
