import type { Metadata } from "next";
import { LegalTemplate } from "@/components/web/LegalTemplate";
import { getPolicy } from "@/components/web/legal-content";
import { JsonLd } from "@/components/web/JsonLd";
import { webPageLd } from "@/lib/jsonld";

const policy = getPolicy("ai-policy");
export const metadata: Metadata = { title: policy.title, description: policy.description };

export default function Page() {
  return (
    <>
      <JsonLd data={webPageLd({ path: "/ai-policy", name: policy.title, description: policy.description, dateModified: policy.updated })} />
      <LegalTemplate slug="ai-policy" />
    </>
  );
}
