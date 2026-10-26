import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { Gate } from "@/components/career/Gate";
import { RoleChooser } from "@/components/career/RoleChooser";
import { roleGroups } from "@/lib/career/framework";
import { careerBackendReady, pageSession } from "@/lib/career/runtime";

export const metadata: Metadata = { title: "Choose a career role" };
export const dynamic = "force-dynamic";

export default async function RolesPage() {
  const groups = roleGroups();
  let chosen = new Set<string>();
  let kind: "ok" | "off" | "signed-out" | "error" = "ok";
  if (!careerBackendReady()) kind = "off";
  else {
    try {
      const s = await pageSession();
      if (!s) kind = "signed-out";
      else chosen = new Set((await s.goals.list()).map((g) => g.roleId));
    } catch {
      kind = "error";
    }
  }
  const total = groups.reduce((n, g) => n + g.roles.length, 0);
  return (
    <>
      <PageHeader
        eyebrow={<Link href="/app/career" className="hover:underline">Career</Link>}
        title="Choose a role"
        subtitle={`${total} roles across ${groups.length} schools. Each one lists the skills it asks for and why, so you can choose with your eyes open.`}
      />
      <Gate kind={kind === "ok" ? null : kind} next="/app/career/roles">
        <RoleChooser groups={groups} chosen={chosen} />
      </Gate>
    </>
  );
}
