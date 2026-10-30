import type { Metadata } from "next";
import { MarketRoom } from "@/components/admin/GrowthPages";

export const metadata: Metadata = { title: "Market" };

export default async function Page({ params }: { params: Promise<{ country: string }> }) {
  const { country } = await params;
  return <MarketRoom country={country} />;
}
