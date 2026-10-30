import type { Metadata } from "next";
import { ColdOpen } from "@/components/landing/ColdOpen";
import { Hero } from "@/components/landing/Hero";
import { ScrollStory } from "@/components/landing/ScrollStory";
import { CountryChips, FinalCta, OpenNow, SafetySection, TrustStrip } from "@/components/landing/Sections";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";

export const metadata: Metadata = {
  title: { absolute: "Providia: find the right opportunity, get ready for it, move forward" },
  description:
    "A global opportunity and career platform for students and early-career people. Discover verified scholarships, fellowships, internships and jobs, see what fits you, prepare what is missing and take the next step.",
  alternates: { canonical: "/" },
};

/** Landing: global opportunity discovery, readiness and action. */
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
      <ColdOpen />
      <Hero />
      <TrustStrip />
      <ScrollStory />
      <OpenNow />
      <SafetySection />
      <CountryChips />
      <FinalCta />
    </>
  );
}
