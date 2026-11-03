import type { Metadata } from "next";
import { FundingCommandCenter } from "@/components/workspace/FundingCommandCenter";

export const metadata: Metadata = { title: "Applications" };

export default function ApplicationsPage() {
  return <FundingCommandCenter />;
}
