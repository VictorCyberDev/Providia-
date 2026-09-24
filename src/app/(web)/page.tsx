import type { Metadata } from "next";
import { ColdOpen } from "@/components/landing/ColdOpen";
import { Hero } from "@/components/landing/Hero";
import { ScrollStory } from "@/components/landing/ScrollStory";
import { CountryChips, FinalCta, OpenNow, SafetySection, TrustStrip } from "@/components/landing/Sections";

export const metadata: Metadata = {
  title: { absolute: "Providia — scholarships that fit you, and help to win them" },
  description: "Find scholarships you actually qualify for, keep your documents safe, and write applications in your own voice. Demo build with sample data.",
};

/** Landing (milestone 2): cold open overlay + hero + trust strip + scroll story + safety + countries. */
export default function Landing() {
  return (
    <>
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
