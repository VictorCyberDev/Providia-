/**
 * Exact, dated public-source interventions for stale collector snapshots. These
 * neither write to the catalogue nor stand in for durable editorial decisions.
 */
const ANFI = "https://www.allnationsfi.com/scholarship/";
const TKA = "https://tkasolidfoundations.org/scholarships/2027-nigerian-scholarship";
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
