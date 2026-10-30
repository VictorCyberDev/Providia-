import type { Metadata } from "next";
import { SponsorAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Sponsored seats" };

export default function Page() {
  return <SponsorAdmin />;
}
