import type { Metadata } from "next";
import { LegalTemplate } from "@/components/web/LegalTemplate";
import { getPolicy } from "@/components/web/legal-content";

const policy = getPolicy("disclaimer");
export const metadata: Metadata = { title: policy.title, description: policy.description };

export default function Page() {
  return <LegalTemplate slug="disclaimer" />;
}
