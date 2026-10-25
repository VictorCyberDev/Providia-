import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { DeltaCard } from "@/components/career/DeltaCard";
import { EvidenceMap } from "@/components/career/EvidenceMap";
import { FirstRun } from "@/components/career/FirstRun";
import { Gate } from "@/components/career/Gate";
import { GapList } from "@/components/career/GapList";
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

const SECTIONS = [
  ["readiness", "Readiness"],
  ["next", "Next step"],
  ["changes", "What changed"],
  ["gaps", "Gaps"],
  ["skills", "Skill map"],
  ["evidence", "Evidence"],
  ["path", "Learning path"],
  ["opportunities", "Opportunities"],
] as const;

export default async function CareerPage({ searchParams }: Props) {
  const sp = await searchParams;
  const problem = typeof sp.problem === "string" ? sp.problem : null;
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
    <div className="flex flex-col gap-10">
      <PageHeader
        eyebrow={`Your goal · ${p.role.schoolName}`}
        title={p.role.name}
        subtitle={p.role.summary}
        action={<Link href="/app/career/goals" className={btn.secondary}>{o.goals.length > 1 ? `Goals (${o.goals.length})` : "Manage goal"}</Link>}
        className="mb-0 lg:mb-0"
      />

      {problem && <Notice title="That could not be done" tone="warning"><p>{problem === "unknown-skill" ? "That skill is not in the career framework." : "Check the details and try again."}</p></Notice>}

      <nav aria-label="On this page" className="-mt-4">
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {SECTIONS.map(([id, label]) => (
            <li key={id} className="shrink-0"><a href={`#${id}`} className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-[14px] font-semibold text-ink shadow-1 hover:bg-surface-2">{label}</a></li>
          ))}
        </ul>
      </nav>

      {o.firstRun === "no_evidence" && (
        <Notice title="You have no recorded evidence yet" tone="accent">
          <p>Everything below starts as unknown, which is where everyone begins. The next step shows where to start. Each lesson you finish, assessment you pass and project that is accepted is recorded and moves this picture.</p>
        </Notice>
      )}

      <Section id="readiness" title="Readiness" intro="How far your evidence goes against what this role asks for.">
        <ReadinessCard p={p} />
      </Section>

      <Section id="next" title="Your next best step" intro="One action, chosen by rules from your gaps and the skill graph, with the reasons.">
        <NextActionCard primary={p.nextBestAction.primary} queue={p.nextBestAction.queue} />
      </Section>

      <Section id="changes" title="What changed since last time">
        <DeltaCard p={p} />
      </Section>

      <Section id="gaps" title="Gaps, highest impact first" intro="Each gap says why it ranks where it does and what closes it. Unknown means nothing is recorded yet, not that you lack the skill.">
        <GapList gaps={p.gaps} />
      </Section>

      <Section id="skills" title="Skill map" intro={`What ${p.role.name} asks for, grouped by competency, with your level in each skill.`}>
        <SkillMap competencies={p.skillMap} />
      </Section>

      <Section id="evidence" title="Evidence map" intro="Every record behind your levels and what each kind of evidence does and does not prove. Nothing recorded is hidden.">
        <EvidenceMap p={p} />
      </Section>

      <Section id="path" title="Learning path" intro="The path Providia maps to this role, with the steps your evidence already covers marked off.">
        {p.path ? <PathCard path={p.path} /> : <p className="rounded-lg bg-surface p-5 text-[15px] leading-6 text-ink-2 shadow-1">No learning path is mapped to this role yet. The courses, projects and simulations under each gap are still the way forward.</p>}
      </Section>

      <Section id="opportunities" title="Related opportunities" intro="Opportunities that share this role's field.">
        <OpportunityList r={p.opportunities} />
      </Section>

      <footer className="flex flex-col gap-2 border-t border-line pt-6 text-[13px] leading-5 text-ink-3">
        <p className="flex flex-wrap items-center gap-2"><Chip>Framework {p.framework.version}</Chip><span>reviewed {p.framework.reviewedOn}</span></p>
        <p>{FRAMEWORK_HONESTY} {p.framework.basis}</p>
      </footer>
    </div>
  );
}
