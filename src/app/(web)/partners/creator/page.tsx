import type { Metadata } from "next";
import { SimplePage } from "@/components/web/SimplePage";
import { CreatorPanel } from "./CreatorPanel";

export const metadata: Metadata = {
  title: "Creator partners",
  description: "Apply to partner with Providia as a creator, use a tracked referral link after approval, and see aggregate commercial results.",
  robots: { index: false, follow: true },
};

export default function CreatorPage() {
  return (
    <SimplePage
      eyebrow="Partners"
      title="Creator partners"
      lede="For creators who can introduce Providia to people who would genuinely use it. Every application and commission rate is reviewed by the Providia team."
    >
      <CreatorPanel />
    </SimplePage>
  );
}
