import type { CvDoc, Profile, VaultDoc } from "@/lib/store";

export type PassportEvidenceStatus = "known" | "missing" | "review-age";

export interface PassportEvidenceItem {
  key: string;
  label: string;
  value: string | null;
  status: PassportEvidenceStatus;
  /** "mastery": an accepted proof-of-skill artifact (read model over mastery submissions, see src/lib/mastery/passport.ts). */
  source: "profile" | "vault" | "cv" | "mastery";
  href: string;
  note?: string;
}

export interface ApplicationPassport {
  facts: PassportEvidenceItem[];
  documents: PassportEvidenceItem[];
  known: number;
  missing: number;
  reviewAge: number;
  total: number;
}

const DAY = 86_400_000;
const REVIEW_AFTER_DAYS = 365;

const levelLabel = (level: Profile["level"]) => {
  if (level === "secondary") return "Secondary school";
  if (level === "undergraduate") return "Undergraduate";
  if (level === "postgraduate") return "Postgraduate";
  return null;
};

const cgpaLabel = (p: Profile) => (p.cgpa ? `${p.cgpa.value.toFixed(2)} / ${p.cgpa.scale}.0` : null);

function profileItem(key: string, label: string, value: string | null, href = "/onboarding"): PassportEvidenceItem {
  return { key, label, value, status: value ? "known" : "missing", source: "profile", href };
}

function newestOfType(vault: VaultDoc[], type: string): VaultDoc | null {
  return vault.filter((d) => d.type === type).sort((a, b) => b.addedAt - a.addedAt)[0] ?? null;
}

function documentItem(vault: VaultDoc[], type: string, label: string, todayMs: number): PassportEvidenceItem {
  const doc = newestOfType(vault, type);
  if (!doc) return { key: type, label, value: null, status: "missing", source: "vault", href: `/app/vault?add=${encodeURIComponent(type)}` };
  const ageDays = Math.max(0, Math.floor((todayMs - doc.addedAt) / DAY));
  const review = ageDays > REVIEW_AFTER_DAYS;
  return {
    key: type,
    label,
    value: doc.name,
    status: review ? "review-age" : "known",
    source: "vault",
    href: `/app/vault/${doc.id}`,
    ...(review ? { note: "Added over a year ago — confirm it is still current before relying on it." } : {}),
  };
}

/**
 * M8 Application Passport: a private, deterministic read model over facts and files the person already stored.
 * It never validates a document, infers a credential, or predicts application/award outcomes.
 * `review-age` is an age reminder only; it does not assert that a document is expired or invalid.
 */
export function buildApplicationPassport(profile: Profile, vault: VaultDoc[], cv: CvDoc | undefined, todayMs = Date.now()): ApplicationPassport {
  const facts: PassportEvidenceItem[] = [
    profileItem("country", "Country", profile.country || null),
    profileItem("level", "Education level", levelLabel(profile.level)),
    profileItem("course", "Course or field", profile.course || profile.fields.join(", ") || null),
    profileItem("institution", "Institution", profile.institution || null),
    profileItem("cgpa", "CGPA", cgpaLabel(profile)),
    {
      key: "cv",
      label: "CV",
      value: cv ? "CV builder has saved details" : null,
      status: cv ? "known" : "missing",
      source: "cv",
      href: "/app/tools/cv",
    },
  ];

  const documents: PassportEvidenceItem[] = [
    documentItem(vault, "passport", "Passport data page", todayMs),
    documentItem(vault, "student-id", "Student ID", todayMs),
    documentItem(vault, "cgpa-slip", "CGPA / transcript evidence", todayMs),
    documentItem(vault, "waec", "WAEC / secondary result", todayMs),
  ];

  const all = [...facts, ...documents];
  return {
    facts,
    documents,
    known: all.filter((i) => i.status === "known").length,
    missing: all.filter((i) => i.status === "missing").length,
    reviewAge: all.filter((i) => i.status === "review-age").length,
    total: all.length,
  };
}
