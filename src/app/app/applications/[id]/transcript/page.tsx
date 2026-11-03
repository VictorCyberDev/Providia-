import type { Metadata } from "next";
import { TranscriptRoute } from "@/components/transcript/TranscriptRoute";

export const metadata: Metadata = { title: "Transcript" };

export default async function TranscriptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TranscriptRoute id={id} />;
}
