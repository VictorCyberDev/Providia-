import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { TwinView } from "@/components/twin/TwinView";
import { loadTwinPayload } from "@/lib/twin/server";

export const metadata: Metadata = { title: "Career Twin" };
export const dynamic = "force-dynamic";

/**
 * The full, explainable picture behind Home: every section with its source and the reason it says what it says, what is still unknown,
 * and the rule that chooses your next step. Same loader as Home (no input; the session decides whose it is).
 */
export default function TwinPage() {
  return (
    <div className="mx-auto max-w-[1040px]">
      <PageHeader
        eyebrow="Career Twin"
        title="Where you are, and why"
        subtitle="One picture of your goal, your evidence, your learning and your applications. Every line says where it came from. It explains; it does not predict, and it never estimates your chance of being hired."
      />
      <Suspense
        fallback={
          <div aria-busy="true" aria-label="Loading your Twin" className="space-y-4">
            <div className="skeleton h-28 rounded-xl" />
            <div className="skeleton h-48 rounded-xl" />
            <div className="skeleton h-48 rounded-xl" />
          </div>
        }
      >
        <Twin />
      </Suspense>
    </div>
  );
}

async function Twin() {
  return <TwinView server={await loadTwinPayload()} />;
}
