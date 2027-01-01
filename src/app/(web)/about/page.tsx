import { COMPANY } from "@/lib/company";
import type { Metadata } from "next";
import Link from "next/link";
import { Block, DemoNote, SimplePage } from "@/components/web/SimplePage";
import { JsonLd } from "@/components/web/JsonLd";
import { aboutPageLd } from "@/lib/jsonld";

export const metadata: Metadata = { title: "About Providia: How We Check Scholarships", description: "Why Providia exists and how it works.", alternates: { canonical: "/about" } };

export default function About() {
  return (
    <>
    <JsonLd data={aboutPageLd({ path: "/about", name: "About Providia", description: "Why Providia exists and how it works.", legalName: COMPANY.legalName })} />
    <SimplePage eyebrow="About" title="Scholarships that fit you, and help to win them." lede="Providia helps students find scholarships they actually qualify for, keep their documents safe, and write applications in their own voice. For students and early-career people anywhere in the world.">
      <DemoNote>This is a demo build. Every scholarship, person, organisation and number here is fictional sample data.</DemoNote>
      <Block title="What we believe">
        <p>Real scholarships never ask you to pay. Neither do we. Trust should come from practices you can check, like sources, dates and how AI is used, not from numbers we can’t back up yet.</p>
      </Block>
      <Block title="How it works">
        <p>
          We read official scholarship pages, check them and date them. Each match shows its reasons. The AI helps you draft, and you always review and submit on the official portal yourself. <Link href="/methodology">Methodology</Link> · <Link href="/editorial">Editorial Policy</Link> ·{" "}
          <Link href="/ai-policy">AI Usage Policy</Link>
        </p>
      </Block>
      <Block title="Who we are">
        <p>
          Providia was started in {COMPANY.country} and is built for people pursuing opportunities anywhere in the world: one place to find opportunities you qualify for, avoid scams and put together strong applications.
        </p>
        <p>
          {COMPANY.legalName}
          {COMPANY.address ? ` · ${COMPANY.address}` : ""} · <Link href="/app/support">Contact us</Link>
        </p>
      </Block>
    </SimplePage>
    </>
  );
}
