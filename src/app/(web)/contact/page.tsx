import type { Metadata } from "next";
import Link from "next/link";
import { Block, SimplePage } from "@/components/web/SimplePage";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = { title: "Contact", description: "How to reach Providia." };

function Reach({ box, fallback }: { box: Parameters<typeof COMPANY.email>[0]; fallback: React.ReactNode }) {
  const e = COMPANY.email(box);
  return e ? <a href={`mailto:${e}`}>{e}</a> : <>{fallback}</>;
}

export default function Contact() {
  return (
    <SimplePage eyebrow="Company" title="Contact" lede="Pick the route that fits, so the right person sees it first.">
      <Block title="Help with your account">
        <p>
          Use <Link href="/app/support">Help &amp; support</Link> in the app — it keeps your context. Or email <Reach box="support" fallback="us from the app" />.
        </p>
      </Block>
      <Block title="Report a scam or a wrong listing">
        <p>
          Use <Link href="/check">Check a scholarship</Link> or the “Report” button on any listing. Reports are sent to the Providia team.
        </p>
      </Block>
      <Block title="Privacy and data requests">
        <p>
          Me › Privacy in the app, or our data-protection lead: <Reach box="privacy" fallback={<Link href="/app/me/privacy/complaint">raise a privacy request</Link>} />. See the{" "}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </Block>
      <Block title="Security">
        <p>
          Report a vulnerability: <Reach box="security" fallback={<Link href="/app/support">message us</Link>} />. See <Link href="/security">Security</Link>.
        </p>
      </Block>
      <Block title="Press and partnerships">
        <p>
          <Reach box="legal" fallback={<Link href="/app/support">Message us</Link>} />
        </p>
      </Block>
    </SimplePage>
  );
}
