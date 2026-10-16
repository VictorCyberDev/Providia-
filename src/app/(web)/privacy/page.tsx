import type { Metadata } from "next";
import { LegalTemplate } from "@/components/web/LegalTemplate";
import { getPolicy } from "@/components/web/legal-content";

const policy = getPolicy("privacy");
export const metadata: Metadata = { title: policy.title, description: policy.description, alternates: { canonical: "/privacy" } };

export default function Page() {
  return <LegalTemplate slug="privacy" />;
}
