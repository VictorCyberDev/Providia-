import { COMPANY } from "@/lib/company";
import type { Metadata } from "next";
import Link from "next/link";
import { Block, SimplePage } from "@/components/web/SimplePage";
import { JsonLd } from "@/components/web/JsonLd";
import { aboutPageLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  title: "About",
  description: "Why Providia exists: verified opportunity intelligence that adapts to a person’s real education, goals and eligibility.",
  alternates: { canonical: "/about" },
};

export default function About() {
  const description = "Providia helps people find verified scholarships, funding and career opportunities, understand why they fit, and prepare stronger applications without hiding the source or the uncertainty.";
  return (
    <>
      <JsonLd data={aboutPageLd({ path: "/about", name: "About Providia", description, legalName: COMPANY.legalName })} />
      <SimplePage eyebrow="About" title="One world. Your path." lede="Providia is a global opportunity-intelligence product: one recognizable system that gets more useful as you tell it what education, goals and eligibility context actually applies to you.">
        <Block title="Why Providia exists">
          <p>Opportunity discovery is noisy. A listing can look relevant and still fail on level, qualification, citizenship, residence, funding or timing. Providia keeps those dimensions separate, shows what it checked and explains what is still missing.</p>
        </Block>
        <Block title="Verified, not just listed">
          <p>Trust should come from evidence you can inspect. Providia links to official sources, records checking context, distinguishes verified information from information that still needs confirmation, and keeps sponsored placement separate from verification.</p>
        </Block>
        <Block title="Local intelligence without a different brand">
          <p>Your education system is not assumed from nationality or network location. Providia can understand qualifications, grading, relevant exams, study context and destination preferences independently, then ask for another detail only when an opportunity needs it.</p>
        </Block>
        <Block title="How applications work">
          <p>Providia can help you prepare and draft, but you remain in control. You review your work and submit through the official provider. Read our <Link href="/methodology">Methodology</Link>, <Link href="/editorial">Editorial Policy</Link> and <Link href="/ai-policy">AI Usage Policy</Link>.</p>
        </Block>
        <Block title="Company and legal reality">
          <p>Providia is operated by {COMPANY.legalName}, based in {COMPANY.country}. International product design does not change the company’s legal identity, governing terms or privacy obligations.</p>
          <p>{COMPANY.address ? `${COMPANY.address} · ` : ""}<Link href="/app/support">Contact us</Link></p>
        </Block>
      </SimplePage>
    </>
  );
}
