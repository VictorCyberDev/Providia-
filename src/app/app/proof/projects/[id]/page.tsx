import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProjectSubmit } from "@/components/proof/ProjectSubmit";
import { getProject, publicProject } from "@/lib/mastery/content";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = getProject((await params).id);
  return { title: p ? p.title : "Project" };
}

export default async function ProjectPage({ params }: Props) {
  const p = getProject((await params).id);
  if (!p) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Project" title={p.title} subtitle={p.summary} />
      <ProjectSubmit project={publicProject(p)} />
    </div>
  );
}
