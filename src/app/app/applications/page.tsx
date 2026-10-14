import type { Metadata } from "next";
import { FundingCommandCenter } from "@/components/workspace/FundingCommandCenter";

export const metadata: Metadata = { title: "Funding Command Center" };

export default function ApplicationsPage() {
  return <FundingCommandCenter />;
}
