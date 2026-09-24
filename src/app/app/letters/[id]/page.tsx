import type { Metadata } from "next";
import { LetterBuilder } from "@/components/letters/LetterBuilder";

export const metadata: Metadata = { title: "Recommendation letter" };

export default async function LetterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ app?: string }> }) {
  const { id } = await params;
  const { app } = await searchParams;
  return <LetterBuilder id={id} appId={app ?? null} />;
}
