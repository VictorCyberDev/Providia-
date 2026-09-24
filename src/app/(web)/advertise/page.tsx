import type { Metadata } from "next";
import Link from "next/link";
import { Block, DemoNote, SimplePage } from "@/components/web/SimplePage";

export const metadata: Metadata = { title: "Advertise with us", description: "Where ads can and can’t appear on Providia." };

export default function Advertise() {
  return (
    <SimplePage eyebrow="Company" title="Advertise with us" lede="Ads keep Providia free for students. They live only where people read, and never where people apply.">
      <DemoNote>Demo build: no ad code is loaded. Ad slots are labelled, empty placeholders with reserved heights.</DemoNote>
      <Block title="Where ads can appear">
        <ul className="list-disc space-y-1 pl-5">
          <li>Public articles, country hubs and category pages only.</li>
          <li>Labelled “Advertisement”, with a reserved height so nothing jumps.</li>
          <li>At most one in-article slot per ~800 words, plus one sidebar slot.</li>
        </ul>
      </Block>
      <Block title="Where ads never appear">
        <ul className="list-disc space-y-1 pl-5">
          <li>Inside the app: dashboard, Vault, workspace, letter builder.</li>
          <li>Sign-up, consent flows and forms.</li>
          <li>Next to Warning listings or scam content, or above a page’s headline.</li>
        </ul>
      </Block>
      <Block title="Sponsored listings">
        <p>
          Sponsored listings carry an amber “Sponsored” label, never the green shield, and meet the same verification rules as every other listing. <Link href="/editorial">Editorial Policy</Link>
        </p>
      </Block>
      <Block title="Get in touch">
        <p>[advertising email]</p>
      </Block>
    </SimplePage>
  );
}
