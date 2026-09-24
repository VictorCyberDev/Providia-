/** Vault / requirement document types. `sensitive` types get extra care copy. */
export const DOC_TYPES: Record<string, { label: string; sensitive?: boolean; why: string; vault: boolean }> = {
  waec: { label: "WAEC / NECO result", why: "Scholarships in Nigeria almost always ask for it.", vault: true },
  jamb: { label: "JAMB UTME result", why: "Needed by many undergraduate awards in Nigeria.", vault: true },
  "cgpa-slip": { label: "CGPA result slip", why: "Shows your current CGPA and scale.", vault: true },
  transcript: { label: "Academic transcript", why: "Most postgraduate awards ask for it.", vault: true },
  "student-id": { label: "Student ID card", why: "Confirms you’re enrolled.", vault: true },
  passport: { label: "Passport data page", sensitive: true, why: "International awards need it to confirm identity and nationality.", vault: true },
  "english-test": { label: "English test result", why: "Required by some destinations; exemptions vary — verify.", vault: true },
  cv: { label: "CV", why: "Most postgraduate and fellowship applications ask for one.", vault: true },
  recommendation: { label: "Recommendation letter", why: "Written and signed by your referee.", vault: false },
  statement: { label: "Personal statement", why: "Your story, in your words.", vault: false },
  "proof-of-funds": { label: "Proof of funds", sensitive: true, why: "Some visas need it. Never share bank logins.", vault: true },
  "admission-letter": { label: "Admission letter", why: "Some awards need an offer first.", vault: true },
  "research-proposal": { label: "Research proposal", why: "Common for PhD funding.", vault: true },
  "state-of-origin": { label: "Certificate of state of origin", why: "State bursaries use it to confirm who is eligible.", vault: true },
};

export const docLabel = (k: string) => DOC_TYPES[k]?.label ?? k;
