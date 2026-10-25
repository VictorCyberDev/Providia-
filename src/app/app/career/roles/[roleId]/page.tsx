import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { levelLabel } from "@/domain/career/evidence";
import type { Importance } from "@/domain/career/types";
import { PageHeader } from "@/components/ui/PageHeader";
import { Gate } from "@/components/career/Gate";
import { GoalForm } from "@/components/career/GoalForm";
import { Card, Chip, Section } from "@/components/career/ui";
import { loadCareerContent } from "@/lib/career/catalog-server";
import { FRAMEWORK_HONESTY, READINESS_DISCLAIMER } from "@/lib/career/copy";
import { findRole, SCHOOL_NAMES } from "@/lib/career/framework";
import { goalView, type GoalView } from "@/lib/career/overview";
import { pickPath } from "@/lib/career/learning-path";
import { careerBackendReady, pageSession } from "@/lib/career/runtime";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ roleId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { roleId } = await params;
  const ref = findRole(roleId);
  return { title: ref ? `${ref.role.name}: career role` : "Career role" };
}

const ORDER: Importance[] = ["core", "important", "supporting"];
const HEADING: Record<Importance, string> = { core: "Core: the role cannot be done without these", important: "Important: expected in the role", supporting: "Supporting: useful, and rarely decisive" };

export default async function RolePage({ params }: Props) {
  const { roleId } = await params;
  const ref = findRole(roleId);
  if (!ref) notFound();
  const { role, framework, vertical } = ref;
  const skillName = new Map(framework.skills.map((s) => [s.id, s.name]));

  let kind: "ok" | "off" | "signed-out" | "error" = "ok";
  let existing: GoalView | null = null;
  let otherGoals = false;
  if (!careerBackendReady()) kind = "off";
  else {
    try {
      const s = await pageSession();
      if (!s) kind = "signed-out";
      else {
        const goals = await s.goals.list();
        const mine = goals.find((g) => g.roleId === role.id);
        existing = mine ? goalView(mine) : null;
        otherGoals = goals.some((g) => g.roleId !== role.id);
      }
    } catch {
      kind = "error";
    }
  }

  const path = pickPath(loadCareerContent().paths, role).chosen;
  const href = `/app/career/roles/${role.id}`;

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        eyebrow={<><Link href="/app/career/roles" className="hover:underline">All roles</Link> · {SCHOOL_NAMES[vertical] ?? vertical}</>}
        title={role.name}
        subtitle={role.summary}
        className="mb-0 lg:mb-0"
      />

      <Section id="requirements" title="What this role asks for" intro={`${role.requirements.length} skills, each with the evidence level the role expects before a skill counts as met.`}>
        <div className="flex flex-col gap-6">
          {ORDER.map((imp) => {
            const reqs = role.requirements.filter((q) => q.importance === imp);
            if (!reqs.length) return null;
            return (
              <div key={imp} className="flex flex-col gap-3">
                <h3 className="text-[16px] font-semibold text-ink">{HEADING[imp]}</h3>
                <ul className="grid gap-3 md:grid-cols-2">
                  {reqs.map((q) => (
                    <li key={q.skill} className="list-none">
                      <Card className="flex h-full flex-col gap-2">
                        <p className="flex flex-wrap items-center gap-2"><span className="text-[16px] font-semibold text-ink">{skillName.get(q.skill) ?? q.skill}</span><Chip>Expects {levelLabel(q.target).toLowerCase()}</Chip></p>
                        <p className="text-[14px] leading-[22px] text-ink-2">{q.why}</p>
                      </Card>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </Section>

      {path && (
        <Section id="path" title="The path mapped to this role">
          <Card className="flex flex-col gap-1.5">
            <p className="text-[17px] font-[680] text-ink">{path.title}</p>
            <p className="text-[15px] leading-6 text-ink-2">{path.summary}</p>
            <p className="text-[13px] text-ink-3">{path.steps.length} steps. Once this is your goal, steps your evidence already covers are marked off.</p>
          </Card>
        </Section>
      )}

      <Section id="goal" title={existing ? "Your goal for this role" : "Make this your goal"} intro="Tell us a little about what you are aiming for. All of it is optional except the role, and none of it changes your readiness, which comes only from your evidence.">
        <Gate kind={kind === "ok" ? null : kind} next={href}>
          {kind === "ok" && <GoalForm roleId={role.id} existing={existing} hasOtherGoals={otherGoals} />}
        </Gate>
      </Section>

      <footer className="flex flex-col gap-2 border-t border-line pt-6 text-[13px] leading-5 text-ink-3">
        <p>{READINESS_DISCLAIMER}</p>
        <p>{FRAMEWORK_HONESTY} {framework.info.basis} Framework version {framework.info.version}, reviewed {framework.info.reviewedOn}.</p>
      </footer>
    </div>
  );
}
