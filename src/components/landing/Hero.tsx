import Link from "next/link";
import { ArrowRight, BookOpen, Briefcase, Search } from "lucide-react";

const stages = [
  { n: "01", Icon: Search, title: "Find funding", copy: "Check eligibility and deadlines at the source.", href: "/scholarships", tone: "bg-accent-soft text-accent-soft-ink" },
  { n: "02", Icon: BookOpen, title: "Build a skill", copy: "Read a lesson and put it to work in a project.", href: "/learn", tone: "bg-info-soft text-info" },
  { n: "03", Icon: Briefcase, title: "Explore a career", copy: "See the skills that matter for a role.", href: "/careers", tone: "bg-gold-soft text-gold" },
] as const;

export function Hero() {
  return (
    <section aria-labelledby="expressive-hero" data-testid="expressive-hero" className="mx-auto grid max-w-[1280px] items-center gap-9 px-5 pb-10 pt-9 sm:px-8 sm:pt-14 lg:grid-cols-[1.06fr_0.94fr] lg:gap-16 lg:px-12 lg:pb-16 lg:pt-20">
      <div className="min-w-0">
        <p className="mb-4 text-sm font-bold tracking-wide text-accent-soft-ink">For students and early-career people</p>
        <h1 id="expressive-hero" className="max-w-[12ch] text-[clamp(2.55rem,6vw,4.9rem)] font-[770] leading-[1.04] tracking-[-0.045em] lg:leading-[1.03] lg:tracking-[-0.055em]">
          <span className="block">Find funding.</span>{" "}
          <span className="block text-accent-soft-ink">Build skills.</span>{" "}
          <span className="block">Make your next move.</span>
        </h1>
        <p className="mt-5 max-w-[46ch] text-base leading-relaxed text-ink-2 sm:text-lg">Explore scholarships and fellowships, practise skills in free lessons, and see what it takes to move into a role you want.</p>
        <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/scholarships" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-accent px-5 py-3 font-semibold text-accent-ink hover:bg-accent-hover">Browse scholarships <ArrowRight aria-hidden className="size-4 shrink-0" /></Link>
          <Link href="/signup" className="inline-flex min-h-12 items-center rounded-sm px-2 font-semibold text-accent-soft-ink underline-offset-4 hover:underline">Create a free account</Link>
        </div>
        <p className="mt-3 text-sm text-ink-3">No account needed to browse or read a lesson.</p>
      </div>
      <div className="relative isolate overflow-hidden rounded-xl border border-line bg-surface px-4 py-5 shadow-1 sm:px-6 sm:py-7">
        <svg aria-hidden="true" viewBox="0 0 380 310" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 -z-10 h-full w-full text-accent-soft-ink opacity-20">
          <path d="M-65 307C12 216 34 235 89 151S225 120 269 52 361 18 431-37" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 6"/>
          <path d="M300 45h22m-11-11v22M339 209h28m-14-14v28M38 83h22M49 72v22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          <circle cx="324" cy="60" r="42" fill="none" stroke="currentColor" strokeWidth="1"/>
          <circle cx="52" cy="253" r="44" fill="none" stroke="currentColor" strokeWidth="1"/>
        </svg>
        <h2 className="px-2 text-lg font-bold text-ink">Three ways to start</h2>
        <ol className="mt-4 grid gap-2">
          {stages.map(({ n, Icon, title, copy, href, tone }) => (
            <li key={n}>
              <Link href={href} className="group flex min-h-[72px] min-w-0 items-center gap-3 rounded-md border border-line bg-bg p-3 hover:border-line-strong hover:bg-surface-2 motion-safe:transition-colors">
                <span className={"grid size-11 shrink-0 place-items-center rounded-sm " + tone}><Icon aria-hidden className="size-5" /></span>
                <span className="min-w-0 flex-1"><span className="block font-bold text-ink">{title}</span><span className="block text-sm leading-snug text-ink-2">{copy}</span></span>
                <span aria-hidden="true" className="hidden text-sm font-semibold tabular-nums text-ink-3 sm:block">{n}</span>
                <ArrowRight aria-hidden className="size-4 shrink-0 text-accent-soft-ink" />
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
