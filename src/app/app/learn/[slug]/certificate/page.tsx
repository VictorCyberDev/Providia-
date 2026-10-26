import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CERTIFICATE_NOT_CLAIMED, CERTIFICATE_SCOPE, publicCertificateView } from "@/domain/learn/completion";
import { PageHeader } from "@/components/ui/PageHeader";
import { BackendOff, Chip, Notice, PROBLEM_COPY, SignInPrompt, btn } from "@/components/learn/ui";
import { SITE_URL } from "@/lib/config";
import { currentLearner, learnBackendReady } from "@/lib/learn/auth";
import { skillName } from "@/lib/learn/labels";
import { learnDeps } from "@/lib/learn/runtime";
import { courseStatus } from "@/lib/learn/service";
import { courseBySlug } from "@/lib/learn/source";

export const metadata: Metadata = { title: "Certificate" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const field = "h-12 w-full rounded-[12px] border border-line bg-surface px-3.5 text-[16px] text-ink";

export default async function CertificatePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const course = courseBySlug(slug);
  const v = typeof sp.v === "string" && /^\d+\.\d+\.\d+$/.test(sp.v) ? sp.v : null;
  const next = `/app/learn/${slug}/certificate${v ? `?v=${v}` : ""}`;

  if (!learnBackendReady()) return <><PageHeader title="Certificate" /><BackendOff /></>;
  const learner = await currentLearner();
  if (!learner) return <><PageHeader title="Certificate" /><SignInPrompt next={next}>Certificates are tied to your account and issued by our server.</SignInPrompt></>;

  const deps = learnDeps();
  const version = v ?? course?.version;
  if (!version) notFound();
  let cert;
  try {
    cert = await deps.store.certificate(learner.id, slug, version);
  } catch {
    return <><PageHeader title="Certificate" /><Notice title="Your certificate is temporarily unavailable" tone="warning"><p>Try again in a moment.</p></Notice></>;
  }
  const problem = typeof sp.problem === "string" ? PROBLEM_COPY[sp.problem] : undefined;

  if (cert) {
    const view = publicCertificateView({ certificate_id: cert.certificateId, status: cert.status, course_title: cert.courseTitle, course_slug: cert.slug, course_version: cert.version, completed_at: cert.completedAt, issued_at: cert.issuedAt, revoked_at: cert.revokedAt, learner_name: cert.learnerName, name_public: cert.namePublic, skills: cert.skills });
    const verifyUrl = `${SITE_URL}/verify/${cert.certificateId}`;
    return (
      <div className="flex flex-col gap-8">
        <PageHeader eyebrow={<Link href="/app/learn" className="hover:text-ink">My learning</Link>} title="Your certificate" />
        {problem && <Notice title="That did not go through" tone="warning"><p>{problem}</p></Notice>}
        <article aria-label="Certificate of course completion" className="mx-auto w-full max-w-[720px] rounded-xl border-2 border-line bg-surface p-6 shadow-1 sm:p-10 print:border-black print:shadow-none">
          <p className="text-[13px] font-semibold uppercase tracking-[0.1em] text-ink-3">Providia · Certificate of course completion</p>
          <p className="mt-6 text-[15px] text-ink-3">This records that</p>
          <p className="mt-1 text-[30px] font-[740] leading-[36px] tracking-[-0.03em] text-ink">{cert.learnerName}</p>
          <p className="mt-4 text-[15px] text-ink-3">completed version {cert.version} of</p>
          <h2 className="mt-1 text-[24px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">{cert.courseTitle}</h2>
          <dl className="mt-6 grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-[150px_1fr]">
            <dt className="text-ink-3">Completed</dt><dd className="text-ink">{day(cert.completedAt)}</dd>
            <dt className="text-ink-3">Certificate id</dt><dd className="font-mono text-ink">{cert.certificateId}</dd>
            <dt className="text-ink-3">Status</dt><dd><Chip tone={cert.status === "valid" ? "accent" : "danger"}>{cert.status === "valid" ? "Valid" : "Revoked"}</Chip></dd>
          </dl>
          {view.skills.length > 0 && (
            <>
              <h3 className="mt-6 text-[16px] font-semibold text-ink">Skills covered</h3>
              <ul className="mt-2 flex flex-col gap-1.5 text-[15px] text-ink-2">{view.skills.map((s) => <li key={s.skill} className="flex flex-wrap justify-between gap-2"><span>{skillName(s.skill)}</span><span className="text-[13px] text-ink-3">{s.basis === "assessed" ? "Assessed" : "Taught, not separately assessed"}</span></li>)}</ul>
            </>
          )}
          <p className="mt-6 text-[14px] leading-5 text-ink-3">{CERTIFICATE_SCOPE}</p>
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[13px] leading-5 text-ink-3">{CERTIFICATE_NOT_CLAIMED.map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="mt-6 break-all text-[13px] text-ink-3">Verify: {verifyUrl}</p>
        </article>

        <section aria-labelledby="share" className="mx-auto flex w-full max-w-[720px] flex-col gap-4 rounded-lg bg-surface p-5 shadow-1 print:hidden">
          <h2 id="share" className="text-[19px] font-[680] text-ink">Sharing and verification</h2>
          <p className="text-[15px] leading-6 text-ink-2">Anyone with the id can check it at <Link href={`/verify/${cert.certificateId}`} className="font-semibold text-accent-soft-ink underline underline-offset-2">{verifyUrl}</Link>. The public page always shows the course, version, dates and whether the certificate is still valid. Your name is shown only if you allow it.</p>
          <form method="post" action="/api/learn/certificate" className="flex flex-col gap-3">
            <input type="hidden" name="action" value="consent" />
            <input type="hidden" name="certificateId" value={cert.certificateId} />
            <input type="hidden" name="slug" value={slug} />
            <label className="flex min-h-11 items-start gap-3 text-[16px] leading-6 text-ink">
              <input type="checkbox" name="namePublic" value="true" defaultChecked={cert.namePublic} className="mt-1 size-5 shrink-0 accent-[var(--pv-accent)]" />
              <span>Show my name on the public verification page</span>
            </label>
            <p><button type="submit" className={btn.quiet}>Save my choice</button></p>
          </form>
          <p className="text-[13px] text-ink-3">To keep a copy, use your browser&apos;s print or save as PDF.</p>
        </section>
      </div>
    );
  }

  // No certificate yet: show exactly what is still required, and only offer to issue when the requirements are met.
  if (!course || version !== course.version) notFound();
  let status;
  try {
    status = await courseStatus(deps, learner.id, course);
  } catch {
    return <><PageHeader title="Certificate" /><Notice title="Your progress is temporarily unavailable" tone="warning"><p>Try again in a moment.</p></Notice></>;
  }
  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow={<Link href={`/learn/${course.slug}`} className="hover:text-ink">{course.title}</Link>} title="Certificate" subtitle={`Completion of version ${course.version}`} />
      {problem && <Notice title="That did not go through" tone="warning"><p>{problem}</p></Notice>}
      <section aria-labelledby="req" className="flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-1">
        <h2 id="req" className="text-[19px] font-[680] text-ink">{status.completion.complete ? "You have met every requirement" : "What is still needed"}</h2>
        <ul className="flex flex-col gap-2 text-[16px] text-ink-2">{status.completion.requirements.map((r) => <li key={r.key}><span aria-hidden>{r.met ? "✓" : "○"}</span> <span className="sr-only">{r.met ? "Met: " : "Not met: "}</span>{r.label} <span className="text-ink-3">· {r.detail}</span></li>)}</ul>
        {!status.completion.complete && (
          <p className="flex flex-wrap gap-3">
            {status.resume && <Link href={`/learn/${course.slug}/${status.resume.id}`} className={btn.primary}>Continue lessons</Link>}
            <Link href={`/app/learn/${course.slug}/assessment`} className={status.resume ? btn.secondary : btn.primary}>Course assessment</Link>
            {course.completion.projectRequired && status.projectAccepted !== true && <Link href={`/app/proof/courses/${course.slug}/project`} className={btn.secondary}>Submit your project</Link>}
          </p>
        )}
      </section>
      {status.completion.complete && (
        <form method="post" action="/api/learn/certificate" className="flex max-w-xl flex-col gap-4 rounded-lg bg-surface p-5 shadow-1">
          <input type="hidden" name="action" value="issue" />
          <input type="hidden" name="slug" value={course.slug} />
          <h2 className="text-[19px] font-[680] text-ink">Issue your certificate</h2>
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-3">
            Your name as it should appear
            <input name="name" required minLength={2} maxLength={80} defaultValue={learner.name ?? ""} autoComplete="name" className={field} />
          </label>
          <label className="flex min-h-11 items-start gap-3 text-[16px] leading-6 text-ink">
            <input type="checkbox" name="namePublic" value="true" className="mt-1 size-5 shrink-0 accent-[var(--pv-accent)]" />
            <span>Show my name on the public verification page (off unless you tick this)</span>
          </label>
          <p className="text-[14px] leading-5 text-ink-3">The certificate names version {course.version}. {CERTIFICATE_SCOPE}</p>
          <p><button type="submit" className={btn.primary}>Issue certificate</button></p>
        </form>
      )}
    </div>
  );
}
