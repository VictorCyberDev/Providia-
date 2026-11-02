import type { Metadata } from "next";
import { AmbassadorJourney } from "@/components/partners/AmbassadorJourney";
import { AmbassadorView } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Ambassador view" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <div className="flex flex-col gap-8">
    <AmbassadorJourney adminId={id} />
    <AmbassadorView id={id} />
  </div>;
}
