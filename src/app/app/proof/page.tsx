import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProofHub, type TaskSummary } from "@/components/proof/ProofHub";
import { loadAssessments, loadProjects, loadSimulations } from "@/lib/mastery/content";

export const metadata: Metadata = { title: "Proof of skill" };

export default function ProofPage() {
  const tasks: TaskSummary[] = [
    ...loadAssessments().map((a) => ({ kind: "assessment" as const, id: a.id, title: a.title, summary: `${a.items.length} questions, scored by the server. Pass mark ${Math.round(a.threshold * 100)}%.`, skills: a.skills, minutes: Math.max(5, a.items.length * 2), reviewer: false })),
    ...loadSimulations().map((s) => ({ kind: "simulation" as const, id: s.id, title: s.title, summary: s.summary, skills: s.skills, minutes: s.estimatedMinutes, reviewer: !s.rubric.checks.some((c) => c.independent) })),
    ...loadProjects().map((p) => ({ kind: "project" as const, id: p.id, title: p.title, summary: p.summary, skills: p.skills, minutes: Math.round(p.estimatedHours * 60), reviewer: !p.rubric.checks.some((c) => c.independent) })),
  ];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Proof"
        title="Show what you can do"
        subtitle="Completing a course is not mastery. Pass an assessment, then do the work: simulations and projects are checked against a rubric, and only accepted work becomes evidence on your Passport."
      />
      <ProofHub tasks={tasks} />
    </div>
  );
}
