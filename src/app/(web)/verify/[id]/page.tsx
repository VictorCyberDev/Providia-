import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CERTIFICATE_NOT_CLAIMED, CERTIFICATE_SCOPE, isCertificateId, normaliseCertificateId, publicCertificateView } from "@/domain/learn/completion";
import { BackendOff, Chip, Notice, btn } from "@/components/learn/ui";
import { learnBackendReady } from "@/lib/learn/auth";
import { skillName } from "@/lib/learn/labels";
import { supabaseStore } from "@/lib/learn/store-supabase";

/**
 * Public certificate verification. Shows only what the learner consented to: the course, its version, the dates and the status, plus the
 * learner's name ONLY when they chose to show it. The revocation reason is never shown. Never cached, so a revocation is visible at once.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify a Providia certificate",
  description: "Check that a Providia course completion certificate exists and see whether it is still valid.",
  robots: { index: false, follow: false },
};

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function VerifyCertificate({ params }: { params: Promise<{ id: string }> }) {
  const raw = (await params).id;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    notFound();
  }
  const id = normaliseCertificateId(decoded);
  if (!isCertificateId(id)) notFound();

  if (!learnBackendReady()) {
    return (
      <div className="mx-auto max-w-[680px] px-5 pb-20 pt-10">
        <h1 className="mb-4 text-[30px] font-[740] leading-[36px] tracking-[-0.03em]">Certificate verification</h1>
        <BackendOff />
      </div>
    );
  }

  let row;
  try {
    row = await supabaseStore().lookup(id);
  } catch {
    return (
      <div className="mx-auto max-w-[680px] px-5 pb-20 pt-10">
        <h1 className="mb-4 text-[30px] font-[740] leading-[36px] tracking-[-0.03em]">Certificate verification</h1>
        <Notice title="Verification is temporarily unavailable" tone="warning"><p>We could not check this certificate right now. This does not mean it is invalid. Please try again in a few minutes.</p></Notice>
      </div>
    );
  }
  if (!row) notFound();
  const c = publicCertificateView(row);
  const valid = c.status === "valid";

  return (
    <article className="mx-auto max-w-[680px] px-5 pb-20 pt-8 lg:pt-14">
      <p className="text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">Certificate verification</p>
      <h1 className="mt-1 text-[30px] font-[740] leading-[36px] tracking-[-0.03em]">{valid ? "This certificate is valid" : "This certificate has been revoked"}</h1>
      <p className="mt-2 font-mono text-[15px] text-ink-2">{c.id}</p>

      <div className="mt-6 flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-1">
        <p className="flex items-center gap-2"><Chip tone={valid ? "accent" : "danger"}>{valid ? "Valid" : "Revoked"}</Chip>{!valid && c.revokedAt && <span className="text-[14px] text-ink-3">since {when(c.revokedAt)}</span>}</p>
        <dl className="grid gap-x-6 gap-y-3 text-[16px] sm:grid-cols-[160px_1fr]">
          {c.learnerName && (<><dt className="text-ink-3">Learner</dt><dd className="font-semibold text-ink">{c.learnerName}</dd></>)}
          <dt className="text-ink-3">Course</dt>
          <dd className="font-semibold text-ink">{c.courseTitle}</dd>
          <dt className="text-ink-3">Course version</dt>
          <dd className="text-ink">{c.courseVersion}</dd>
          <dt className="text-ink-3">Completed</dt>
          <dd className="text-ink">{when(c.completedAt)}</dd>
          <dt className="text-ink-3">Issued</dt>
          <dd className="text-ink">{when(c.issuedAt)}</dd>
        </dl>
        {!c.learnerName && <p className="text-[14px] leading-5 text-ink-3">The learner has not chosen to show their name on this page.</p>}
      </div>

      {c.skills.length > 0 && (
        <section aria-labelledby="skills" className="mt-8">
          <h2 id="skills" className="text-[19px] font-[680] text-ink">Skills covered</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {c.skills.map((s) => (
              <li key={s.skill} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface px-4 py-3 shadow-1">
                <span className="text-[16px] font-semibold text-ink">{skillName(s.skill)}</span>
                <span className="text-[13px] text-ink-3">{s.basis === "assessed" ? "Assessed in the course assessment" : "Taught in the course, not separately assessed"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="meaning" className="mt-8 flex flex-col gap-3">
        <h2 id="meaning" className="text-[19px] font-[680] text-ink">What this certificate means</h2>
        <p className="text-[16px] leading-6 text-ink-2">{CERTIFICATE_SCOPE}</p>
        <ul className="list-disc space-y-1 pl-6 text-[15px] leading-6 text-ink-2">{CERTIFICATE_NOT_CLAIMED.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="text-[14px] leading-5 text-ink-3">This page shows what Providia’s records say right now. It was generated by our server from the certificate record, not from anything in the link.</p>
        <p><Link href={`/learn/${c.courseSlug}`} className={btn.secondary}>See the course</Link></p>
      </section>
    </article>
  );
}
