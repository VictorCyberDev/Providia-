import type { Metadata } from "next";
import { LegalTemplate } from "@/components/web/LegalTemplate";
import { getPolicy } from "@/components/web/legal-content";
import { JsonLd } from "@/components/web/JsonLd";
import { webPageLd } from "@/lib/jsonld";

const policy = getPolicy("security");
export const metadata: Metadata = { title: policy.title, description: policy.description, alternates: { canonical: "/security" } };

export default function Page() {
  return (
    <>
      <JsonLd data={webPageLd({ path: "/security", name: policy.title, description: policy.description, dateModified: policy.updated })} />
      <LegalTemplate slug="security" />
    </>
  );
}
