import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubmissionLoader } from "@/components/proof/SubmissionLoader";

export const metadata: Metadata = { title: "Evaluation" };

export default async function SubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Proof" title="Evaluation" subtitle="What was checked, what was judged, and what it does and does not prove." />
      <SubmissionLoader id={id} />
    </div>
  );
}
