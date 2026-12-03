import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function Hero() {
  return (
    <section className="mx-auto grid max-w-[1280px] items-center gap-8 px-5 pb-8 pt-8 sm:px-8 sm:pt-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14 lg:px-14 lg:pb-16 lg:pt-20">
      <div className="min-w-0">
        <p className="mb-4 text-[14px] font-semibold text-accent-soft-ink">
          For students and early-career people worldwide
        </p>
        <h1 className="max-w-[720px] text-[clamp(2.375rem,6vw,4.75rem)] font-[760] leading-[1.05] tracking-[-0.045em]">
          Find opportunities. Build your skills. Move forward.
        </h1>
        <p className="mt-4 max-w-[540px] text-[17px] leading-7 text-ink-2 sm:text-[20px]">
          Browse scholarships, fellowships and internships with links to the official source. See what you need to apply, or build a skill for your next step.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button href="/opportunities" iconRight={<ArrowRight aria-hidden />} className="min-h-11">
            Browse opportunities
          </Button>
          <Link href="/signup" className="inline-flex min-h-11 items-center px-2 text-[15px] font-semibold text-accent-soft-ink underline underline-offset-4">
            Create a free account
          </Link>
        </div>
        <p className="mt-3 text-[14px] leading-6 text-ink-3">Browse without an account. Providia never charges an application fee.</p>
      </div>

      <div className="rounded-lg border border-line bg-surface p-5 sm:p-7">
        <h2 className="text-xl font-bold tracking-tight">Start with what you need</h2>
        <ul className="mt-3 divide-y divide-line">
          <li><Link href="/scholarships/for/closing-soon" className="flex min-h-11 items-center gap-2 py-3 font-semibold text-accent-soft-ink hover:underline">Scholarships closing soon <ArrowRight aria-hidden className="size-4 shrink-0" /></Link></li>
          <li><Link href="/learn" className="flex min-h-11 items-center gap-2 py-3 font-semibold text-accent-soft-ink hover:underline">Explore learning and Paths <ArrowRight aria-hidden className="size-4 shrink-0" /></Link></li>
          <li><Link href="/tools/scholarship-recommendation-letter" className="flex min-h-11 items-center gap-2 py-3 font-semibold text-accent-soft-ink hover:underline">Prepare a referee request <ArrowRight aria-hidden className="size-4 shrink-0" /></Link></li>
        </ul>
      </div>
    </section>
  );
}
