import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/web/JsonLd";
import { GlobalUniversityDocumentDirectory } from "@/components/web/GlobalUniversityDocumentDirectory";
import { SITE_URL } from "@/lib/config";
import { GLOBAL_UNIVERSITY_DOCUMENT_SUPPORT } from "@/lib/global-university-document-support";

export const metadata: Metadata = {
  title: "350 Global Universities: Scholarship Reference Preparation | Providia",
  description: "Find 350 universities across 10 countries, verify institutional websites and create free, clearly marked unofficial referee-request documents. Official university letterheads must come from authorized offices.",
  alternates: { canonical: "/university-document-templates" },
};
export default function GlobalUniversityDocumentSupportPage() {
  return (
    <main className="mx-auto max-w-6xl px-5 pb-20 pt-10">
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Scholarship reference preparation for 350 universities",
        url: `${SITE_URL}/university-document-templates`,
        description: "Institution identity directory and free unofficial referee-request preparation, not university-issued stationery.",
      }}/>
      <nav className="text-sm text-ink-3">
        <Link href="/recommendation-letters" className="underline underline-offset-4">Recommendation letter guides</Link>
        {" / "} University directory
      </nav>
      <header className="mt-8 max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-widest text-accent-soft-ink">Global scholarship preparation</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">
          Prepare a scholarship reference request for any of 350 universities
        </h1>
        <p className="mt-4 text-lg leading-8 text-ink-2">
          Search {GLOBAL_UNIVERSITY_DOCUMENT_SUPPORT.length} institutions in 10 countries.
          Select a university to prefill our free request-email and referee-briefing tool.
          The original university website is provided so you can confirm official procedures.
        </p>
        <p className="mt-5 rounded-xl border border-line bg-surface p-4 text-sm leading-6 text-ink-2">
          <strong className="text-ink">University identification is not official stationery authorization.</strong>
          {" "}These are neutral student-preparation documents, not letters, seals, logos, signatures
          or institutional endorsements issued by the named universities.
        </p>
      </header>
      <GlobalUniversityDocumentDirectory/>
      <section className="mt-14 max-w-3xl space-y-3">
        <h2 className="text-2xl font-bold">How do I obtain actual official letterhead?</h2>
        <p className="leading-7 text-ink-2">
          Contact the professor, lecturer, registrar or authorized university office who will
          write or issue your recommendation. If the receiving scholarship asks for formal
          stationery, that official should use the university’s approved template and submission process.
          Public branding pages do not authorize third parties to produce official correspondence.
        </p>
        <p className="leading-7 text-ink-2">
          This distinction protects both the student and the referee. Review the
          {" "}<Link href="/scholarship-references/chevening" className="underline">Chevening</Link>
          {" "}and{" "}<Link href="/scholarship-references/fulbright-us-student-study-research" className="underline">Fulbright Study/Research</Link>
          {" "}guides to see why official requirements differ.
        </p>
      </section>
    </main>
  );
}
