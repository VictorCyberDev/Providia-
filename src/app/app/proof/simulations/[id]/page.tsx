import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { SimulationRunner } from "@/components/proof/SimulationRunner";
import { getSimulation, publicSimulation } from "@/lib/mastery/content";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const sim = getSimulation((await params).id);
  return { title: sim ? sim.title : "Work simulation" };
}

export default async function SimulationPage({ params }: Props) {
  const sim = getSimulation((await params).id);
  if (!sim) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Work simulation" title={sim.title} subtitle={sim.summary} />
      <SimulationRunner sim={publicSimulation(sim)} />
    </div>
  );
}
