import type { Metadata } from "next";
import { StatementFlow } from "@/components/workspace/StatementFlow";

export const metadata: Metadata = { title: "Personal statement" };

export default async function StatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StatementFlow appId={id} />;
}
