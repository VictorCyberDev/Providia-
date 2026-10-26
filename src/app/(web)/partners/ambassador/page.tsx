import type { Metadata } from "next";
import { SimplePage } from "@/components/web/SimplePage";
import { AmbassadorPanel } from "./AmbassadorPanel";

export const metadata: Metadata = { title: "Campus ambassadors", description: "Apply to share Providia on your campus, get approved messaging and tracked links, and see aggregate results for your own links.", robots: { index: false, follow: true } };

export default function AmbassadorPage() {
  return (
    <SimplePage eyebrow="Partners" title="Campus ambassadors" lede="Share Providia with students who would use it. A person reviews every application. You see results for your own links in aggregate only, never who joined.">
      <AmbassadorPanel />
    </SimplePage>
  );
}
