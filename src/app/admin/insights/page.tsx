import type { Metadata } from "next";
import { InsightsAdmin } from "@/components/admin/InsightsAdmin";

export const metadata: Metadata = { title: "Insights" };

export default function AdminInsightsPage() {
  return <InsightsAdmin />;
}
