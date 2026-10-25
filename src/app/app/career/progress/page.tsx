import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { DeltaCard } from "@/components/career/DeltaCard";
import { Gate } from "@/components/career/Gate";
import { btn, Notice, ProgressBar, ReadinessChip, Section, day } from "@/components/career/ui";
import { loadCareerPage } from "@/lib/career/page-data";

export const metadata: Metadata = { title: "Career progress" };
export const dynamic = "force-dynamic";

export default async function ProgressPage() {
  const page = await loadCareerPage();
  const header = <PageHeader eyebrow={<Link href="/app/career" className="hover:underline">Career</Link>} title="Progress over time" subtitle="A compact record of your readiness for your primary goal, stored each time your evidence changes." />;
  if (page.kind !== "ok") return <>{header}<Gate kind={page.kind} next="/app/career/progress" /></>;
  const p = page.overview.primary;
  if (!p) {
    return (
      <>
        {header}
        <Notice title="Choose a goal to start tracking progress">
          <p>Progress is recorded against your primary goal.</p>
          <p className="mt-3"><Link href="/app/career/roles" className={btn.primary}>Choose a role</Link></p>
        </Notice>
      </>
    );
  }
  const rows = [...p.history].reverse();
  return (
    <div className="flex flex-col gap-10">
      {header}
      <Section id="since" title={`${p.role.name}: what changed since last time`}>
        <DeltaCard p={p} more={false} />
      </Section>
      <Section id="timeline" title="Timeline" intro="Newest first. A snapshot is stored only when something changed, so every row is a real change. Coverage is evidence against the role's requirements, not a chance of being hired.">
        {rows.length === 0 ? (
          <p className="rounded-lg bg-surface p-5 text-[15px] leading-6 text-ink-2 shadow-1">No snapshots are stored yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg bg-surface shadow-1">
            <table className="w-full min-w-[520px] text-left text-[15px]">
              <caption className="sr-only">Career readiness snapshots for {p.role.name}</caption>
              <thead>
                <tr className="border-b border-line text-[13px] uppercase tracking-[0.06em] text-ink-3">
                  <th scope="col" className="px-5 py-3 font-semibold">Date</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Label</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Coverage</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Met</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.at} className="border-b border-line last:border-0">
                    <td className="px-5 py-3 text-ink-2">{day(r.at)}</td>
                    <td className="px-5 py-3"><ReadinessChip label={r.label} /></td>
                    <td className="px-5 py-3"><div className="flex min-w-32 items-center gap-3"><div className="flex-1"><ProgressBar value={r.coverage} label={`Coverage ${r.coverage} percent on ${day(r.at)}`} /></div><span className="w-10 text-right tabular-nums text-ink">{r.coverage}%</span></div></td>
                    <td className="px-5 py-3 tabular-nums text-ink-2">{r.met} of {p.readiness.counts.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
