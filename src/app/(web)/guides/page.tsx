import type { Metadata } from "next";
import Link from "next/link";
import { GUIDES } from "@/content/guides";
import { TOPICS, cycle } from "@/components/web/topics";

export const metadata: Metadata = {
  title: "Scholarship application guides",
  description: "How to apply for scholarships, write a personal statement, get recommendation letters, avoid scams and prepare documents. Guides that apply to one country say so in their titles.",
  alternates: { canonical: "/guides" },
};

export default function GuidesIndex() {
  return (
    <div className="mx-auto max-w-[900px] px-5 pb-16 pt-6 lg:pt-14">
      <header className="mb-8 flex flex-col gap-3">
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">Scholarship guides</h1>
        <p className="text-[17px] leading-[26px] text-ink-2">Practical help for every step, from finding a scholarship to submitting a strong application.</p>
      </header>
      <aside className="mb-8 rounded-xl border border-line bg-surface p-5"><h2 className="text-xl font-bold">Need a scholarship recommendation?</h2><p className="mt-2 text-sm leading-6 text-ink-2">Check reference requirements and prepare a free request for your lecturer or supervisor before applying.</p><Link href="/recommendation-letters" className="mt-3 inline-flex min-h-11 items-center font-semibold text-accent-soft-ink underline">See the recommendation letter guides and tool</Link></aside>
      <ul className="grid gap-4 sm:grid-cols-2">
        {GUIDES.map((g) => (
          <li key={g.slug}>
            <Link href={`/guides/${g.slug}`} className="flex h-full flex-col gap-2 rounded-lg bg-surface p-5 shadow-1 transition-shadow hover:shadow-2">
              <span className="text-[18px] font-[660] leading-6 tracking-[-0.01em] text-ink">{g.title}</span>
              <span className="text-[15px] leading-[22px] text-ink-3">{g.description}</span>
              <span className="mt-auto text-[13px] text-ink-3">{g.readMinutes} min read</span>
            </Link>
          </li>
        ))}
      </ul>
      <section className="mt-12">
        <h2 className="mb-3 text-[19px] font-[680]">Scholarship lists {cycle()}</h2>
        <ul className="flex flex-wrap gap-2">
          {TOPICS.map((t) => (
            <li key={t.slug}>
              <Link href={`/scholarships/for/${t.slug}`} className="inline-flex min-h-9 items-center rounded-full bg-surface px-3.5 text-[14px] font-medium text-ink-2 shadow-1 hover:text-ink">
                {t.title}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
