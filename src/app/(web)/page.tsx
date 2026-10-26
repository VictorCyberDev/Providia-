import type { Metadata } from "next";
import { ColdOpen } from "@/components/landing/ColdOpen";
import { Hero } from "@/components/landing/Hero";
import { ScrollStory } from "@/components/landing/ScrollStory";
import { CountryChips, FinalCta, OpenNow, SafetySection, TrustStrip } from "@/components/landing/Sections";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";

export const metadata: Metadata = {
  title: { absolute: "Providia: scholarships for international students, checked against official pages" },
  description: "Fully funded scholarships, fellowships and grants for international students in the UK, USA, Canada, Europe, Asia and Africa, checked against official pages, with the date of each check. Find ones you qualify for and get help applying.",
  alternates: { canonical: "/" },
};

/** Landing (milestone 2): cold open overlay + hero + trust strip + scroll story + safety + countries. */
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
