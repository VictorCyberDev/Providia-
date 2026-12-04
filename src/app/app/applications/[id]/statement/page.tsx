import type { Metadata } from "next";
import { StatementFlow } from "@/components/workspace/StatementFlow";
import { getRuntimeOpportunities } from "@/data/runtime";

export const metadata: Metadata = { title: "Personal statement" };

export const dynamic = "force-dynamic";

export default async function StatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const opportunities = await getRuntimeOpportunities();
  return <StatementFlow appId={id} opportunities={opportunities} />;
}
