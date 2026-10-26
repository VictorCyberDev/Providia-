import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { InterviewHub, type HubRole } from "@/components/launch/InterviewHub";
import { FRAMEWORKS } from "@/domain/career/registry";
import { loadInterviews } from "@/lib/launch/interviews";

export const metadata: Metadata = { title: "Interview practice" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** Role-appropriate interview practice with improvement tracking. Practice is coverage feedback only, never skill evidence. */
export default async function InterviewsPage({ searchParams }: Props) {
  const q = await searchParams;
  const { sets } = loadInterviews();
  const roles: HubRole[] = sets
    .filter((s) => s.kind === "role")
    .flatMap((s) => {
      const role = FRAMEWORKS.flatMap((f) => f.roles).find((r) => r.id === s.roleId);
      return role ? [{ id: role.id, name: role.name, questions: s.questions.length }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const opp = one(q.opp);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Career launch" title="Interview practice" subtitle="Practise real interview questions for a role, a scholarship or admissions panel, and see which parts of a strong answer you covered." />
      <InterviewHub roles={roles} initialRole={one(q.role)} opportunity={/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(opp) ? opp : null} />
    </div>
  );
}
