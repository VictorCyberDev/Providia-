import type { Metadata } from "next";
import { ApplicationOS } from "@/components/workspace/ApplicationOS";
import { getRuntimeOpportunities } from "@/data/runtime";

export const metadata: Metadata = { title: "Application OS" };

export const dynamic = "force-dynamic";

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const opportunities = await getRuntimeOpportunities();
  return <ApplicationOS id={id} opportunities={opportunities} />;
}
