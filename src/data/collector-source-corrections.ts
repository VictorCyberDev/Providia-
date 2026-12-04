/**
 * Exact, dated public-source interventions for stale collector snapshots. These
 * neither write to the catalogue nor stand in for durable editorial decisions.
 */
const ANFI = "https://www.allnationsfi.com/scholarship/";
const TKA = "https://tkasolidfoundations.org/scholarships/2027-nigerian-scholarship";
const PLANT_HEALTH_SLUG = "planthealth-erasmus-mundus-2027-2029";
const PLANT_HEALTH_HOME = "https://planthealth.upv.es/web/";
const PLANT_HEALTH_FORM = "https://www.planthealth.upv.es/user/create_applicant";
const PLANT_HEALTH_GUIDE = "https://www.planthealth.webs.upv.es/web/apply/application-procedure/";
const PLANT_HEALTH_CALENDAR = "https://www.planthealth.upv.es/web/apply/calendar-deadlines/";
const plantHealthChecked = "2026-12-04";

const CSC_SHARED_2027 = "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/";
const CSC_APPROVED_COURSES_2027 = "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-eligible-courses/";
const STRATHCLYDE_SHARED = "https://www.strath.ac.uk/studywithus/scholarships/commonwealthsharedscholarship/";
const cscSharedChecked = "2026-12-04";
const cscSharedCountries = "BD BZ BW DM SZ FJ GA GH GD GY IN JM KE KI LS MW MY MV MU MS MZ NA NR NG PK PG RW SH LC VC WS SL SB ZA LK TZ GM TG TO TV UG VU ZM".split(" ");

const checked = "2026-12-03";

function sourceMatches(raw: unknown, url: string): boolean {
  if (typeof raw !== "string") return false;
  try {
    const seen = new URL(raw);
    const canonical = new URL(url);
    return seen.protocol === "https:" &&
      !seen.username && !seen.password &&
      seen.host.replace(/^www\./, "") === canonical.host.replace(/^www\./, "") &&
      seen.pathname.replace(/\/$/, "") === canonical.pathname.replace(/\/$/, "");
  } catch {
    return false;
  }
}

export function reviewKnownCollectorSnapshot(record: Record<string, unknown>): Record<string, unknown> | null {
  if (record.collected !== true) return record;
  if (
    record.slug === "2027-commonwealth-shared-scholarship" &&
    record.officialUrl === CSC_SHARED_2027 &&
    record.deadline === "2026-12-08" &&
    record.deadlineNote === "16:00 GMT" &&
    record.updatedAt === "2026-10-27" &&
    record.lastVerified === "2026-10-27" &&
    record.eligibleCountries === "any" &&
    (record.verification === null || record.verification === undefined) &&
    record.summary === "A UK government scholarship for Master’s studies, open to African nationals from eligible Commonwealth countries, covering tuition and living costs." &&
    record.article && typeof record.article === "object" &&
    "howToApply" in record.article && Array.isArray(record.article.howToApply) &&
    record.article.howToApply[0] === "1. Secure admission to a UK Master’s course at a participating university." &&
    Array.isArray(record.requirements) &&
    record.requirements.some((item: unknown) => Boolean(item && typeof item === "object" && "label" in item && item.label === "Two institutional references"))
  ) {
    // Preserve canonical identity, funding, time and the prior overall review date.
    const summary = "UK Master’s funding for applicants from listed Commonwealth countries, including Nigeria, Ghana, India, Bangladesh and Pakistan. Apply to CSC Central by 8 December at 16:00 GMT.";
    return {
      ...record,
      summary,
      eligibleCountries: [...cscSharedCountries],
      eligibilityNote: "Citizenship or refugee status and permanent residence in eligible Commonwealth countries are required. Check the CSC’s other rules and your university’s separate admissions procedure.",
      verification: {
        eligibility: { status: "confirmed", source: CSC_SHARED_2027, checkedAt: cscSharedChecked, method: "editorial", evidence: "The current CSC call lists eligible countries and distinguishes nationality or refugee status, permanent residence, degree standard and financial need." },
        deadline: { status: "confirmed", source: CSC_SHARED_2027, checkedAt: cscSharedChecked, method: "editorial", evidence: "The current CSC call gives 8 December 2026 at 16:00 GMT; university timing varies." },
      },
      requirements: record.requirements.map((item: unknown) =>
        item && typeof item === "object" && "label" in item && item.label === "Two institutional references"
          ? { ...item, label: "At least two signed references as PDFs; use institutional letterhead or email showing the sender’s details. Upload them by the CSC deadline." }
          : item
      ),
      article: {
        ...record.article,
        dek: summary,
        whoFor: [
          "Citizens and people granted refugee status by an eligible Commonwealth country who are also permanently resident in an eligible Commonwealth country.",
          "Applicants for an approved UK Master’s course who could not otherwise afford to study in the UK.",
          "By September 2027, applicants need a 2:1 equivalent first degree or a lower second-class degree plus a relevant postgraduate qualification. Check the CSC’s rules on prior work or study in high-income countries.",
        ],
        howToApply: [
          "Find your exact Master’s course on the CSC approved list and check your university’s scholarship instructions for when to apply for course admission.",
          "Submit to CSC Central by 16:00 GMT on 8 December 2026, with proof of citizenship or refugee status, complete transcripts and at least two signed references uploaded by the deadline.",
          "Follow the university’s separate admissions process. For example, Strathclyde asks applicants to wait for its scholarship nomination before submitting a course application.",
        ],
        commonMistake: "Waiting for a university offer before applying to CSC Central. The CSC deadline still applies; universities set their own admissions steps and timing.",
      },
      sources: Array.isArray(record.sources)
        ? [...new Set([...record.sources, CSC_APPROVED_COURSES_2027, STRATHCLYDE_SHARED])]
        : record.sources,
    };
  }
  if (
    record.slug === PLANT_HEALTH_SLUG &&
    record.deadline === "2026-12-31" &&
    record.updatedAt === "2026-11-21" &&
    record.lastVerified === "2026-11-21" &&
    !record.deadlineNote &&
    Array.isArray(record.requirements) && record.requirements.length === 0 &&
    sourceMatches(record.officialUrl, PLANT_HEALTH_HOME) &&
    record.verification && typeof record.verification === "object" &&
    "applicationPortal" in record.verification &&
    record.verification.applicationPortal && typeof record.verification.applicationPortal === "object" &&
    "status" in record.verification.applicationPortal && record.verification.applicationPortal.status === "unchecked" &&
    record.article && typeof record.article === "object"
  ) {
    // Keep canonical provider identity, global review dates, funding and the
    // machine civil deadline intact; only the individually rechecked fields change.
    return {
      ...record,
      deadlineNote: "Official first-call cutoff: 23:59 CET (UTC+1)",
      verification: {
        ...record.verification,
        deadline: { status: "confirmed", source: PLANT_HEALTH_FORM, checkedAt: plantHealthChecked, method: "editorial", evidence: "The public registration page gives 31 December 2026 at 23:59 CET for the first call." },
        eligibility: { status: "confirmed", source: PLANT_HEALTH_GUIDE, checkedAt: plantHealthChecked, method: "editorial", evidence: "The admission procedure names the subject, equivalent credits, English and final-year conditions." },
        applicationPortal: { status: "confirmed", source: PLANT_HEALTH_FORM, checkedAt: plantHealthChecked, method: "editorial", evidence: "The official FAQ links to this public registration screen for the current intake. No account was created and submission was not tested." },
      },
      requirements: [
        { doc: "transcript", label: "Complete official academic transcript; include the degree certificate or the provider’s accepted final-year proof.", status: "confirmed" },
        { doc: "recommendation", label: "Two references on the mandatory PlantHealth template in the application portal. Each requires referee contact details, an original signature and an institutional stamp.", status: "confirmed" },
      ],
      article: {
        ...record.article,
        whoFor: [
          "Applicants with a BSc in Agronomy, Agricultural Sciences or a related field and at least 4 ECTS in Plant Health or Crop Protection, or equivalent.",
          "Applicants in the final BSc year may apply with current transcripts and the provider’s accepted proof; the degree must be complete before the programme starts.",
          "The provider lists B2 English proof unless English is your native language, and accepts a university letter confirming a fully English-taught BSc as an alternative.",
        ],
        howToApply: [
          "Read the provider’s application procedure and open the official first-call form below.",
          "Gather academic records, your CV, any required language evidence and both references. Use the portal templates for the references and declaration on honour.",
          "Submit everything in the consortium portal before the first-call cutoff. The provider does not consider application documents sent separately by email.",
        ],
        commonMistake: "Waiting for the 20 May–15 June 2027 round: this later round is for self-funded applicants or applicants with external support, not Erasmus Mundus scholarships.",
        typicalTimeline: "First-call scholarship window: 1 October–31 December 2026. The consortium expects results by the end of February 2027.",
      },
      sources: Array.isArray(record.sources)
        ? [...new Set([...record.sources, PLANT_HEALTH_FORM, PLANT_HEALTH_GUIDE, PLANT_HEALTH_CALENDAR])]
        : record.sources,
    };
  }
  if (
    record.slug === "tka-solid-foundations-2027-nigerian-scholarship" &&
    record.deadline === "2026-12-20" &&
    sourceMatches(record.officialUrl, TKA)
  ) {
    // Both the sponsor index and actual application slot mark this exact intake
    // closed. The prose timetable alone is not evidence of open enrollment.
    return null;
  }
  if (
    record.slug !== "all-nations-fellowship-international-scholarship-2027" ||
    record.deadline !== "2027-01-15" ||
    !sourceMatches(record.officialUrl, ANFI) ||
    record.updatedAt !== "2026-11-26"
  ) return record;

  // This known safety correction intentionally does not grant a verified badge.
  const summary = "ANFI's 2027 scholarship is for eligible full-time undergraduates who are active in church. Check the provider for eligible countries and how it applies the 3.0 CGPA minimum.";
  return {
    ...record,
    summary,
    amountText: "",
    minCgpa: null,
    eligibleCountries: [],
    eligibilityNote: "The guidelines refer to eligible countries and a CGPA of at least 3.0 but do not list the countries or the grading scale. Do not assume that all countries or a particular scale qualify.",
    lastVerified: checked,
    updatedAt: checked,
    verification: {
      funding: { status: "unconfirmed", source: ANFI, checkedAt: checked, method: "editorial", evidence: "The public application describes help with school fees but does not specify an amount or a living stipend." },
      eligibility: { status: "unconfirmed", source: ANFI, checkedAt: checked, method: "editorial", evidence: "The eligible-country list and CGPA scale are not stated." },
    },
    requirements: [
      { doc: "statement", label: "Check whether your application requires a one-page letter to the scholarship committee", status: "verify" },
      { doc: "recommendation", label: "Referee contact details requested by the current application form", status: "confirmed" },
      { doc: "transcript", label: "Transcript or provider-accepted alternative showing CGPA", status: "confirmed" },
      { doc: "student-id", label: "Proof of enrollment: school letter or student ID", status: "confirmed" },
    ],
    article: {
      dek: summary,
      whoFor: [
        "Full-time undergraduates at accredited tertiary institutions in eligible countries.",
        "Students who meet the provider’s requirements for church attendance, service and academic progress.",
        "Applicants must have a CGPA of at least 3.0. The provider does not state the scale on its guidelines page.",
      ],
      whatYouGet: "The current form describes help with school fees. The sponsor does not publish an award amount or confirm a living stipend.",
      howToApply: [
        "Open the sponsor’s scholarship page and select Apply NOW.",
        "Gather this year’s school fee schedule or invoice, a transcript or accepted alternative, and proof of enrollment.",
        "Follow the current form for references. It says referees get a form by email; do not send written recommendations separately unless the application asks for them.",
        "Use the form linked by the sponsor to submit by 15 January 2027 at 5:00 p.m. MST. The listed email is for questions, not document submissions.",
      ],
      commonMistake: "Assuming the enquiry email is the application route.",
      tips: "The guidelines and the application describe references differently. Follow the current form and check unclear requirements with the sponsor.",
    },
  };
}

/** The source-specific official form is separate from the programme's source identity. */
export function confirmedPlantHealthApplicationForm(
  slug: string,
  portal: { status: string; source?: string; checkedAt?: string } | undefined,
) {
  return slug === PLANT_HEALTH_SLUG &&
    portal?.status === "confirmed" && portal.source === PLANT_HEALTH_FORM &&
    portal.checkedAt === plantHealthChecked
    ? PLANT_HEALTH_FORM : undefined;
}
