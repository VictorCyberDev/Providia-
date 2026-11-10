import type { Metadata } from "next";
import { AmbassadorJourney } from "@/components/partners/AmbassadorJourney";
import { AmbassadorView } from "@/components/admin/GrowthPages2";
import { ApplicationReview } from "@/components/admin/ApplicationReview";

export const metadata: Metadata = { title: "Ambassador view" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ review?: string }> }) {
  const { id } = await params;
  const { review } = await searchParams;
  return (
    <div className="flex flex-col gap-10">
      <ApplicationReview id={id} focus={review === "1"} />

      <AmbassadorView id={id} />

      <section className="flex flex-col gap-4 border-t border-line pt-8">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-3">Program experience</p>
          <h2 className="mt-1 text-[22px] font-[700] tracking-[-0.02em]">Progressive ambassador page preview</h2>
          <p className="mt-1 max-w-3xl text-[13px] leading-6 text-ink-3">
            This secondary preview shows the progression, missions, rewards and earning gates the ambassador receives. The original admin dashboard above remains the primary read-only view.
          </p>
        </div>
        <AmbassadorJourney adminId={id} />
      </section>
    </div>
  );
}
