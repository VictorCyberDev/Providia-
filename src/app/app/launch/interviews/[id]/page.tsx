import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { InterviewRunner } from "@/components/launch/InterviewRunner";

export const metadata: Metadata = { title: "Practice interview" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function InterviewSessionPage({ params }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Interview practice" title="Practice interview" subtitle="Answer in your own words. Nothing here is a test of your skills and nothing changes your Passport." />
      <InterviewRunner id={id} />
    </div>
  );
}
