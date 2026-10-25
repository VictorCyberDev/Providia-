import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { Gate } from "@/components/career/Gate";
import { GoalsList } from "@/components/career/GoalsList";
import { btn, Notice } from "@/components/career/ui";
import { careerBackendReady, pageSession } from "@/lib/career/runtime";
import { goalView, type GoalView } from "@/lib/career/overview";

export const metadata: Metadata = { title: "Career goals" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function GoalsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const problem = typeof sp.problem === "string" ? sp.problem : null;
  let kind: "ok" | "off" | "signed-out" | "error" = "ok";
  let goals: GoalView[] = [];
  if (!careerBackendReady()) kind = "off";
  else {
    try {
      const s = await pageSession();
      if (!s) kind = "signed-out";
      else goals = (await s.goals.list()).map((g) => goalView(g));
    } catch {
      kind = "error";
    }
  }
  return (
    <>
      <PageHeader
        eyebrow={<Link href="/app/career" className="hover:underline">Career</Link>}
        title="Your goals"
        subtitle="Keep as many goals as you like. One is primary: it drives your readiness, your next step and your progress."
        action={<Link href="/app/career/roles" className={btn.primary}>Add a goal</Link>}
      />
      {problem && <div className="mb-6"><Notice title="That could not be done" tone="warning"><p>{problem === "not-found" ? "That goal does not exist." : "Check the details and try again."}</p></Notice></div>}
      <Gate kind={kind === "ok" ? null : kind} next="/app/career/goals">
        {kind === "ok" && (goals.length ? <GoalsList goals={goals} /> : (
          <Notice title="You have no goals yet">
            <p>Choose a role to set your first goal. It becomes your primary goal.</p>
            <p className="mt-3"><Link href="/app/career/roles" className={btn.primary}>Choose a role</Link></p>
          </Notice>
        ))}
      </Gate>
    </>
  );
}
