import type { Metadata } from "next";
import { PricingAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Pricing" };

export default function Page() {
  return <PricingAdmin />;
}
