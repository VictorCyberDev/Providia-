import type { Metadata } from "next";
import { ExperimentsAdmin } from "@/components/experiments/ExperimentsAdmin";

export const metadata: Metadata = { title: "Experiments" };

export default function AdminExperimentsPage() {
  return <ExperimentsAdmin />;
}
