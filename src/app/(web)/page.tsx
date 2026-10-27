import type { Metadata } from "next";
import { GlobalLanding } from "@/components/landing/GlobalLanding";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";

export const metadata: Metadata = {
  title: { absolute: "Providia — verified opportunities matched to your path" },
  description: "Verified scholarships, funding and career opportunities matched to your education, goals and eligibility, with clear reasons and official-source checks.",
  alternates: { canonical: "/" },
};

export default function Landing() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: "Providia", url: SITE_URL, logo: `${SITE_URL}/icons/icon-512.png` },
            {
              "@type": "WebSite",
              name: "Providia",
              url: SITE_URL,
              publisher: { "@id": `${SITE_URL}/#org` },
              potentialAction: { "@type": "SearchAction", target: `${SITE_URL}/scholarships?q={search_term_string}`, "query-input": "required name=search_term_string" },
            },
          ],
        }}
      />
      <GlobalLanding />
    </>
  );
}
