import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { EvidenceMap } from "@/components/career/EvidenceMap";
import { FirstRun } from "@/components/career/FirstRun";
import { Gate } from "@/components/career/Gate";
import { GapList, TopGaps } from "@/components/career/GapList";
import { UpgradeNudge } from "@/components/plus/UpgradeNudge";
import { NextActionCard } from "@/components/career/NextActionCard";
import { OpportunityList } from "@/components/career/OpportunityList";
import { PathCard } from "@/components/career/PathCard";
import { ReadinessCard } from "@/components/career/ReadinessCard";
import { RoleChooser } from "@/components/career/RoleChooser";
import { SkillMap } from "@/components/career/SkillMap";
import { btn, Chip, Notice, Section } from "@/components/career/ui";
import { FRAMEWORK_HONESTY } from "@/lib/career/copy";
import { roleGroups } from "@/lib/career/framework";
import { loadCareerPage } from "@/lib/career/page-data";

export const metadata: Metadata = { title: "Career" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Two levels (docs/UX_SIMPLIFICATION_PLAN.md): the overview answers "how ready am I and what do I do next"; each tab holds one kind of detail. */
const TABS = [
  ["overview", "Overview"],
  ["skills", "Skills and gaps"],
  ["evidence", "Evidence"],
  ["path", "Learning path"],
  ["opportunities", "Opportunities"],
] as const;
type Tab = (typeof TABS)[number][0];
const tabOf = (v: unknown): Tab => (TABS.some(([id]) => id === v) ? (v as Tab) : "overview");

export default async function CareerPage({ searchParams }: Props) {
  const sp = await searchParams;
  const problem = typeof sp.problem === "string" ? sp.problem : null;
  const tab = tabOf(sp.tab);
  const page = await loadCareerPage();
  const groups = roleGroups();

  if (page.kind !== "ok") {
    return (
      <>
        <PageHeader eyebrow="Career Intelligence" title="Career" subtitle="Pick a role, see exactly what it asks for, and track how your evidence measures up." />
        <Gate kind={page.kind} next="/app/career">
          <RoleChooser groups={groups} />
        </Gate>
      </>
    );
  }

  const o = page.overview;
  const p = o.primary;

  if (!o.hasGoal) {
    return (
      <>
        <PageHeader eyebrow="Career Intelligence" title="Career" subtitle="Turn a goal into a plan you can check against your own evidence." action={<Link href="/app/career/roles" className={btn.primary}>Choose a role</Link>} />
        <FirstRun groups={groups} hasEvidence={o.evidenceCount > 0} />
      </>
    );
  }

  if (!p) {
    return (
      <>
        <PageHeader eyebrow="Career Intelligence" title="Career" action={<Link href="/app/career/roles" className={btn.primary}>Choose a role</Link>} />
        <Notice title="Your primary goal cannot be assessed" tone="warning">
          <p>The role in your goal is no longer in the career framework, so there is nothing to compare your evidence with. Choose another role, or manage your goals.</p>
          <p className="mt-3"><Link href="/app/career/goals" className={btn.secondary}>Manage goals</Link></p>
        </Notice>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={`Your goal · ${p.role.schoolName}`}
        title={p.role.name}
        action={<Link href="/app/career/goals" className={btn.secondary}>{o.goals.length > 1 ? `Goals (${o.goals.length})` : "Manage goal"}</Link>}
        className="mb-0 rounded-xl border border-line bg-gold-soft px-4 py-5 sm:px-6 lg:mb-0"
      />

      {problem && <Notice title="That could not be done" tone="warning"><p>{problem === "unknown-skill" ? "That skill is not in the career framework." : "Check the details and try again."}</p></Notice>}

      <nav aria-label="Career sections" data-testid="career-tabs">
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {TABS.map(([id, label]) => (
            <li key={id} className="shrink-0">
              <Link
                href={id === "overview" ? "/app/career" : `/app/career?tab=${id}`}
                aria-current={tab === id ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full px-4 text-[14px] font-semibold ${tab === id ? "bg-ink text-bg" : "bg-surface text-ink shadow-1 hover:bg-surface-2"}`}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {tab === "overview" && (
        <>
          {o.firstRun === "no_evidence" && (
            <Notice title="You have no recorded evidence yet" tone="accent">
              <p>Everything starts as unknown, which is where everyone begins. Each lesson, passed assessment and accepted project moves this picture.</p>
            </Notice>
          )}
          <Section id="readiness" title="Readiness">
            <ReadinessCard p={p} />
          </Section>
          <Section id="next" title="Your next step">
            <NextActionCard primary={p.nextBestAction.primary} queue={p.nextBestAction.queue} />
          </Section>
          <Section id="gaps" title="Biggest gaps">
            <TopGaps gaps={p.gaps} allHref="/app/career?tab=skills" />
            {p.gaps.length > 0 && <UpgradeNudge surface="career_gaps" context="career-overview" title={`You have ${p.gaps.length} gap${p.gaps.length === 1 ? "" : "s"} between your evidence and this role`} body="Plus builds a tracked improvement plan and recomputes it as you learn." />}
          </Section>
          {!p.changes.first && p.changes.summary.length > 0 && (
            <p className="text-[15px] leading-6 text-ink-2" data-testid="career-changed">
              <span className="font-semibold text-ink">Since last time: </span>{p.changes.summary[0]!.replace(/\.$/, "")}.{" "}
              <Link href="/app/career/progress" className="font-semibold text-accent underline-offset-4 hover:underline">See progress over time</Link>
            </p>
          )}
          <details className="rounded-lg bg-surface shadow-1" data-testid="career-method">
            <summary className="flex min-h-12 cursor-pointer items-center px-5 py-3 text-[15px] font-semibold text-ink">How this is calculated</summary>
            <div className="flex flex-col gap-2 border-t border-line px-5 pb-5 pt-4 text-[13px] leading-5 text-ink-3">
              <p className="flex flex-wrap items-center gap-2"><Chip>Framework {p.framework.version}</Chip><span>reviewed {p.framework.reviewedOn}</span></p>
              <p>{FRAMEWORK_HONESTY} {p.framework.basis}</p>
            </div>
          </details>
        </>
      )}

      {tab === "skills" && (
        <>
          <Section id="gaps" title="Gaps, highest impact first" intro="Open a gap to see why it ranks there and what closes it. Unknown means nothing is recorded yet.">
            <GapList gaps={p.gaps} />
          </Section>
          <Section id="skills" title="Skill map" intro={`What ${p.role.name} asks for, grouped by competency, with your level in each skill.`}>
            <SkillMap competencies={p.skillMap} />
          </Section>
        </>
      )}

      {tab === "evidence" && (
        <Section id="evidence" title="Evidence map" intro="Every record behind your levels, and what each kind of evidence does and does not prove.">
          <EvidenceMap p={p} />
        </Section>
      )}

      {tab === "path" && (
        <Section id="path" title="Learning path" intro="The path mapped to this role, with the steps your evidence already covers marked off.">
          {p.path ? <PathCard path={p.path} /> : <p className="rounded-lg bg-surface p-5 text-[15px] leading-6 text-ink-2 shadow-1">No learning path is mapped to this role yet. The courses, projects and simulations under each gap are still the way forward.</p>}
        </Section>
      )}

      {tab === "opportunities" && (
        <Section id="opportunities" title="Related opportunities" intro="Opportunities that share this role's field.">
          <OpportunityList r={p.opportunities} />
        </Section>
      )}
    </div>
  );
}
