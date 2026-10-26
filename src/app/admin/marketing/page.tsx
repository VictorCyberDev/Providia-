import type { Metadata } from "next";
import { MarketingAdmin } from "@/components/admin/MarketingAdmin";

export const metadata: Metadata = { title: "Marketing" };

export default function AdminMarketingPage() {
  return <MarketingAdmin />;
}
