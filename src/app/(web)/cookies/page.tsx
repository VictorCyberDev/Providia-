import type { Metadata } from "next";
import { LegalTemplate } from "@/components/web/LegalTemplate";
import { getPolicy } from "@/components/web/legal-content";

const policy = getPolicy("cookies");
export const metadata: Metadata = { title: policy.title, description: policy.description, alternates: { canonical: "/cookies" } };

export default function Page() {
  return <LegalTemplate slug="cookies" />;
}
