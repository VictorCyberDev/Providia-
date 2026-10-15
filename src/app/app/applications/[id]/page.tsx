import type { Metadata } from "next";
import { ApplicationOS } from "@/components/workspace/ApplicationOS";

export const metadata: Metadata = { title: "Application OS" };

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ApplicationOS id={id} />;
}
