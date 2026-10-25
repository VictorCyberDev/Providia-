import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { AssessmentRunner } from "@/components/proof/AssessmentRunner";
import { publicAssessment } from "@/domain/mastery/scorer";
import { getAssessment } from "@/lib/mastery/content";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = getAssessment((await params).id);
  return { title: a ? a.title : "Assessment" };
}

export default async function AssessmentPage({ params }: Props) {
  const a = getAssessment((await params).id);
  if (!a) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Assessment" title={a.title} subtitle={`Scored by the server. Pass mark ${Math.round(a.threshold * 100)}%. Passing records "assessed" evidence, which is weaker than showing the work in a project or simulation.`} />
      <AssessmentRunner assessment={publicAssessment(a)} />
    </div>
  );
}
