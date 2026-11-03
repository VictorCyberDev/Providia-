import type { Metadata } from "next";
import Link from "next/link";
import { Compass, FileCheck2, ListChecks, ShieldCheck, Sparkles, UserRound } from "lucide-react";

export const metadata: Metadata = { title: "How Providia works" };

const STEPS = [
  { icon: UserRound, title: "Tell us enough to understand your situation", body: "Where you study, your level and your course. Nothing more until it is needed." },
  { icon: Compass, title: "Providia finds relevant opportunities", body: "Scholarships open to someone like you, ranked for you. You can always browse everything too." },
  { icon: Sparkles, title: "Providia explains why they fit", body: "Each match shows what fits and the one thing that would sharpen it." },
  { icon: ListChecks, title: "Providia helps you prepare", body: "It shows what each application needs and opens the right help for your country and school." },
  { icon: ShieldCheck, title: "You apply through the official channel", body: "Providia never submits for you. You apply on the funder's own website." },
  { icon: FileCheck2, title: "Providia keeps you on track", body: "Deadlines, what is left, and the next step when you come back." },
];

export default function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-[28px] font-[720] leading-8 tracking-[-0.025em] text-ink">How Providia works</h1>
      <ol className="mt-5 space-y-4">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-4 rounded-xl bg-surface p-4 shadow-1">
            <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-soft-ink"><s.icon className="size-5" strokeWidth={1.8} /></span>
            <div><h2 className="text-[16px] font-[650] text-ink"><span className="sr-only">Step {i + 1}: </span>{s.title}</h2><p className="mt-0.5 text-[14px] leading-5 text-ink-3">{s.body}</p></div>
          </li>
        ))}
      </ol>
      <p className="mt-6"><Link href="/app/explore" className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-[15px] font-semibold text-accent-ink">See my scholarships</Link></p>
    </div>
  );
}
