import type { Metadata } from "next";
import { ScamChecker } from "@/components/scam/ScamChecker";

export const metadata: Metadata = {
  title: "Check a scholarship — Scam Shield",
  description: "Paste a link or message and see which of our 6 scam warning signs it matches. Free, on your device.",
  alternates: { canonical: "/check" },
};

/** Public Scam Shield checker. No ads next to scam content. */
export default function CheckPage() {
  return <ScamChecker mode="public" />;
}
