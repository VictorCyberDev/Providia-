import type { Metadata } from "next";
import Link from "next/link";
import { Block, DemoNote, SimplePage } from "@/components/web/SimplePage";

export const metadata: Metadata = { title: "Contact", description: "How to reach Providia." };

export default function Contact() {
  return (
    <SimplePage eyebrow="Company" title="Contact" lede="Pick the route that fits, so the right person sees it first.">
      <DemoNote>Demo build: these addresses are placeholders and nothing you send here is delivered.</DemoNote>
      <Block title="Help with your account">
        <p>Signed in? Use Help in the app — it keeps your context. Otherwise: [support email].</p>
      </Block>
      <Block title="Report a scam or a wrong listing">
        <p>
          Use <Link href="/check">Check a scholarship</Link> or the “Report” button on any listing. A person reviews every report.
        </p>
      </Block>
      <Block title="Privacy and data requests">
        <p>
          Me › Privacy in the app, or our data-protection contact: [dpo email]. See the <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </Block>
      <Block title="Security">
        <p>
          Report a vulnerability to [security email]. See <Link href="/security">Security</Link>.
        </p>
      </Block>
      <Block title="Press and partnerships">
        <p>[press email] · [partnerships email]</p>
      </Block>
    </SimplePage>
  );
}
