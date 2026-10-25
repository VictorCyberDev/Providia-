import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { ReviewQueue } from "@/components/proof/ReviewQueue";

export const metadata: Metadata = { title: "Reviewer queue" };

export default function ReviewPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Reviewer" title="Proof waiting for review" subtitle="Work that automatic checks cannot accept on their own. A reviewer's approval is the authority that creates the evidence." />
      <ReviewQueue />
    </div>
  );
}
