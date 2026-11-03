import { findInstitution, type InstitutionRecord } from "../institutions/registry";
import type { TranscriptPolicy } from "../requirements/types";

/**
 * Transcript Assistant guidance: what to do, who must send it, whether an upload is enough.
 * Order of knowledge: institution record -> country/office guidance -> generic. It never claims more than it knows:
 * country guidance is phrased as "usually", and always ends with "check your institution's own instructions".
 */
export interface TranscriptGuidance {
  heading: string;
  /** One-sentence statement of what this application needs. */
  need: string;
  /** Can the student's own upload satisfy it? */
  uploadEnough: boolean | "unknown";
  institutionMustSend: boolean;
  steps: string[];
  extras: Array<{ kind: "translation" | "credential_evaluation"; text: string }>;
  /** Where the guidance comes from. */
  basis: "institution" | "country" | "generic";
  institutionName?: string;
  links: Array<{ label: string; url: string }>;
  caveat: string;
  /** True when the policy is unknown: the UI shows "View official requirement". */
  unverified: boolean;
  policySource?: { name: string; url?: string; checkedAt?: string };
}

/** The office that usually issues transcripts, by country. Phrased as a pointer, not a promise. */
const OFFICE: Record<string, { office: string; note?: string }> = {
  NG: { office: "the Registry or Academic Affairs office", note: "Many Nigerian universities process requests there, often with a fee, and it can take days to weeks." },
  GH: { office: "the Registry or Academic Affairs office", note: "Processing times vary, so ask early." },
  KE: { office: "the Registrar (Academic Affairs)", note: "Ask whether they can send it directly to the funder." },
  ZA: { office: "the Academic Administration or Student Records office", note: "An academic record is usually requested through the student portal." },
  IN: { office: "the Controller of Examinations or the university registrar", note: "Marksheets and transcripts are often separate documents. Ask for both if unsure." },
  GB: { office: "your university's student records or registry team", note: "Many UK universities issue transcripts through the student portal." },
  US: { office: "your registrar's office", note: "Many US colleges use an online ordering service for transcripts, which can send them electronically. Your registrar's page says which." },
  CA: { office: "your registrar's office", note: "Many Canadian universities order transcripts online through the student portal." },
  DE: { office: "the Prüfungsamt (examinations office) or Studierendensekretariat", note: "Ask for a Transcript of Records in English if the application is not in German." },
  AU: { office: "your university's student administration", note: "Transcripts are usually requested through the student portal." },
  CN: { office: "the registrar or graduate school office", note: "Documents often need a stamp or notarisation. Check the official page." },
};

export interface GuidanceInput {
  country: string | null | undefined;
  institutionName?: string;
  policy?: TranscriptPolicy;
  /** Test seam; production uses the built-in registry. */
  institutions?: readonly InstitutionRecord[];
}

const CAVEAT = "Check your institution's own instructions: processes change and differ between schools.";

export function transcriptGuidance(i: GuidanceInput): TranscriptGuidance {
  const policy: TranscriptPolicy = i.policy ?? { mode: "unknown" };
  const inst = findInstitution(i.institutionName, i.country ?? undefined, i.institutions);
  const country = i.country ? OFFICE[i.country.toUpperCase()] : undefined;
  const official = policy.mode === "official_required";
  const mustSend = Boolean(policy.directDelivery);

  const need = mustSend
    ? "This application needs an official transcript sent to the funder directly by your school."
    : official
      ? "This application needs an official transcript, issued by your school."
      : policy.mode === "copy_accepted"
        ? "This application accepts a copy of your transcript."
        : "This application requires an academic transcript, but Providia has not verified the exact delivery method. Check the official application instructions before sending it.";

  const uploadEnough: TranscriptGuidance["uploadEnough"] = mustSend ? false : official ? false : policy.mode === "copy_accepted" ? true : "unknown";

  const links: TranscriptGuidance["links"] = [];
  const steps: string[] = [];
  let basis: TranscriptGuidance["basis"] = "generic";

  if (inst) {
    basis = "institution";
    if (inst.officialDocumentGuidance) steps.push(inst.officialDocumentGuidance);
    steps.push(inst.transcriptMethod === "portal" ? `Request it through ${inst.name}'s student portal.` : `Request it from ${inst.name}'s registrar.`);
    if (inst.registrarUrl) links.push({ label: `${inst.name} registrar`, url: inst.registrarUrl });
    if (inst.portalUrl) links.push({ label: `${inst.name} student portal`, url: inst.portalUrl });
  } else if (country) {
    basis = "country";
    steps.push(`Contact ${country.office} at ${i.institutionName?.trim() ? i.institutionName.trim() : "your institution"}. ${country.note ?? ""}`.trim());
  } else {
    steps.push("Check your institution's registrar or exams office for an official copy.");
  }

  if (policy.platformDelivery) steps.push("The funder's application platform asks your school for it. Enter your school's contact details there, and tell your registrar to expect the request.");
  if (mustSend) {
    steps.push("Ask them to send it straight to the funder. Give them the funder's name and the application reference from the official page.");
    steps.push("Mark it as requested here so Providia keeps it on your list while you wait.");
  } else if (official) {
    steps.push("Ask for a sealed or institution-issued copy. Keep the original envelope or file unopened if it is sealed.");
    steps.push("Add the issued copy to Documents when you have it.");
  } else {
    steps.push("Add your copy to Documents. It stays private to you.");
  }

  const extras: TranscriptGuidance["extras"] = [];
  if (policy.translationRequired) extras.push({ kind: "translation", text: "The official page asks for a translation. Do this after you have the transcript. Use a translator the funder accepts." });
  if (policy.credentialEvaluationRequired) extras.push({ kind: "credential_evaluation", text: "The official page asks for a credential evaluation. This is separate from your transcript and from converting your grades. It needs your transcript first." });

  return {
    heading: official ? "Get your official transcript" : "Add your transcript",
    need, uploadEnough, institutionMustSend: mustSend, steps, extras, basis,
    ...(inst ? { institutionName: inst.name } : i.institutionName?.trim() ? { institutionName: i.institutionName.trim() } : {}),
    links, caveat: CAVEAT,
    unverified: policy.mode === "unknown" || policy.confidence === "unknown",
    ...(policy.source ? { policySource: { ...policy.source, ...(policy.checkedAt ? { checkedAt: policy.checkedAt } : {}) } } : {}),
  };
}
