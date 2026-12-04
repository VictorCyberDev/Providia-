type ApplicationMilestone = {
  date: string; display: string; time: string; cutoff?: string; checked?: string;
  name: string; detail: string; guide?: string; source: string;
  providerResource?: { label: string; url: string };
};

/** Selected published application milestones for 2027 intake, separate from the live opportunity inventory. */
export const APPLICATION_MILESTONES = [
  {
    date: "2026-11-20", display: "20 Nov 2026", time: "Check official time",
    name: "Cambridge Mastercard Foundation — fee-waiver request only",
    detail: "For applicants whose country is not automatically exempt. This is NOT the master's scholarship deadline; apply by your specific course's funding date.",
    guide: "/guides/mastercard-foundation-scholarships-2027",
    source: "https://www.mastercardfoundation.fund.cam.ac.uk/apply/how-apply"
  },
  {
    date: "2026-11-30", display: "30 Nov 2026", time: "11:59 a.m. CET", cutoff: "2026-11-30T11:59:00+01:00",
    name: "ETH Zurich Excellence Scholarship (ESOP)",
    detail: "Complete the master's admission and ESOP requirements within ETH's international application window.",
    guide: "/guides/eth-zurich-esop-scholarship-2027",
    source: "https://ethz.ch/en/studium/master/bewerbung/termine.html"
  },
  {
    date: "2026-11-30", display: "30 Nov 2026", time: "Check official time",
    name: "Berea College — international first-year admission",
    detail: "University admissions deadline, not a standalone scholarship application. Follow the international applicant checklist.",
    guide: "/guides/full-ride-usa-scholarships-2027",
    source: "https://www.berea.edu/admissions/admission-information/deadlines-and-important-dates"
  },
  {
    date: "2026-12-01", display: "1 Dec 2026", time: "23:59 CET", cutoff: "2026-12-01T23:59:00+01:00",
    name: "Mundus MAPP — Erasmus Mundus scholarship-track deadline",
    detail: "Indicate scholarship interest in the programme admission form. Do not rely on the later self-funded deadline.",
    guide: "/guides/erasmus-mundus-scholarships-2027",
    source: "https://www.mundusmapp.org/admissions-calendar/"
  },
  {
    date: "2026-12-08", display: "8 Dec 2026", time: "16:00 GMT", cutoff: "2026-12-08T16:00:00Z", checked: "4 Dec 2026",
    name: "Commonwealth Shared Scholarships — 2027/28",
    detail: "Submit the CSC scholarship application by this cutoff, including at least two references. Separately apply for admission to an approved Master’s course and check that university’s own timing and requirements.",
    guide: "/guides/commonwealth-shared-scholarship-2027",
    source: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/",
    providerResource: {
      label: "Check approved Master’s courses",
      url: "https://cscuk.fcdo.gov.uk/commonwealth-shared-scholarships-eligible-courses/"
    }
  },
  {
    date: "2026-12-31", display: "31 Dec 2026", time: "11:59 p.m. New York time (EST)",
    cutoff: "2027-01-01T04:59:00Z", checked: "4 Dec 2026",
    name: "Camp Rising Sun — December and unlisted regions",
    detail: "For Nigeria, other unlisted regions, and the provider’s named December regions. Both your application and one reference from a non-family adult must arrive by this cutoff. If your region is listed separately, use its own date instead.",
    source: "https://www.lajf.org/crs2027",
    providerResource: { label: "Check the reference deadline and time zone", url: "https://www.lajf.org/faq-crs" },
  },
  {
    date: "2027-01-15", display: "15 Jan 2027", time: "11:59 p.m. New York time (EST)",
    cutoff: "2027-01-16T04:59:00Z", checked: "4 Dec 2026",
    name: "Camp Rising Sun — California, Ecuador and the Netherlands",
    detail: "Only for applicants from California (not the entire US), Ecuador or the Netherlands. Both your application and adult non-family reference are due. Check the provider’s other dates for any other named region.",
    source: "https://www.lajf.org/crs2027",
    providerResource: { label: "Check the reference deadline and time zone", url: "https://www.lajf.org/faq-crs" },
  },
  {
    date: "2027-01-31", display: "31 Jan 2027", time: "23:59 CET",
    cutoff: "2027-01-31T23:59:00+01:00", checked: "3 Dec 2026",
    name: "Radboud Scholarship — initial application",
    detail: "Select the scholarship in your Master’s application in OSIRIS and submit by this date. The later file-completion deadline does not allow a new application.",
    guide: "/guides/fully-funded-scholarships-abroad-for-nigerian-students",
    source: "https://www.ru.nl/en/education/scholarships/radboud-scholarship-programme"
  },
  {
    date: "2027-02-14", display: "14 Feb 2027", time: "23:59 CET",
    cutoff: "2027-02-14T23:59:00+01:00", checked: "3 Dec 2026",
    name: "Radboud Scholarship — complete an existing file",
    detail: "Only for applicants who submitted by 31 January. Make sure any requested corrections, missing documents, and applicable handling fee are resolved. This is not a new application window.",
    guide: "/guides/fully-funded-scholarships-abroad-for-nigerian-students",
    source: "https://www.ru.nl/en/education/scholarships/radboud-scholarship-programme"
  }
] as const satisfies readonly ApplicationMilestone[];

export function upcomingApplicationMilestones(now = new Date()): readonly ApplicationMilestone[] {
  const today = now.toISOString().slice(0, 10);
  return APPLICATION_MILESTONES.filter((d: ApplicationMilestone) =>
    d.cutoff ? Date.parse(d.cutoff) > now.getTime() : d.date >= today,
  );
}
