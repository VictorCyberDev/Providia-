import type { Metadata } from "next";
import Link from "next/link";
import { SimplePage } from "@/components/web/SimplePage";

export const metadata: Metadata = { title: "Status", description: "Providia service status." };

export default function Status() {
  return (
    <SimplePage eyebrow="Company" title="Status">
      <p className="text-[17px] leading-[27px] text-ink-2">
        We post known outages and incidents here. There are none right now. If something isn’t working for you, <Link href="/app/support">message us</Link> and we’ll look into
        it.
      </p>
    </SimplePage>
  );
}
