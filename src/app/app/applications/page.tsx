import type { Metadata } from "next";
import { FundingCommandCenter } from "@/components/workspace/FundingCommandCenter";
import { getRuntimeOpportunities } from "@/data/runtime";

export const metadata: Metadata = { title: "Funding Command Center" };

export const dynamic = "force-dynamic";

export default async function ApplicationsPage() {
  const opportunities = await getRuntimeOpportunities();
  return <FundingCommandCenter opportunities={opportunities} />;
}
