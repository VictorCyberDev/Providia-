import type { Metadata } from "next";
import { COMPANY } from "@/lib/company";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Block, SimplePage } from "@/components/web/SimplePage";
import { institutionPilotEnabled, MAX_PILOT_SEATS, PILOT_LENGTH_WEEKS } from "@/lib/growth/institution-pilot";

export const metadata: Metadata = {
  title: "Discuss a scholarship readiness cohort",
  description: "A proposed cohort pilot for student-support teams who want to make it easier for learners to find and prepare for funding.",
  robots: { index: false, follow: true },
};

export default function CohortPilotPage() {
  if (!institutionPilotEnabled(process.env.INSTITUTION_PILOT_INTAKE_ENABLED, COMPANY.domain)) notFound();

  return (
    <SimplePage eyebrow="For institutions" title="Help a cohort get ready to apply for funding" lede="For university student-support teams, foundations and NGOs. Discuss a small, sponsored pilot that helps learners find funding and prepare earlier, without charging them to access an official application.">
      <Block title="What we can scope together">
        <ul className="list-disc space-y-2 pl-5">
          <li>One coordinator, up to {MAX_PILOT_SEATS} learners, and an initial {PILOT_LENGTH_WEEKS}-week pilot.</li>
          <li>A shareable funding search and a short start guide that takes learners from browsing to saving a listing and checking its official deadline.</li>
          <li>A short, aggregate end-of-pilot summary where participation is high enough to protect privacy. No attendee roster, student documents, contact list or individual activity is shared through this pilot.</li>
        </ul>
      </Block>
      <Block title="What this does not change">
        <p>Students can still browse free and go directly to the provider. Sponsorship buys cohort support, not placement in the catalogue, access to student data, or influence over award decisions. The pilot does not guarantee a scholarship.</p>
      </Block>
      <Block title="Start with a scope conversation">
        <p>Use the press and partnerships option on our contact page. Include the name of your organisation, approximate cohort size, starting month and what you want learners to accomplish. Please do not send student names, records or documents.</p>
        <p className="mt-3"><Link href="/contact">Contact Providia about a cohort pilot</Link></p>
        <p className="mt-2 text-sm">No payment or commitment is required to discuss scope. Timing, price and reporting are agreed separately.</p>
      </Block>
    </SimplePage>
  );
}
