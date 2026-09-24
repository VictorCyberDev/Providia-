import type { Metadata } from "next";
import { ScamChecker } from "@/components/scam/ScamChecker";

export const metadata: Metadata = { title: "Check a scholarship" };

export default function AppCheckPage() {
  return <ScamChecker mode="app" />;
}
