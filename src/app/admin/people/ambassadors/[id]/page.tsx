import type { Metadata } from "next";
import { AmbassadorView } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Ambassador view" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AmbassadorView id={id} />;
}
