import { DEMO_MODE } from "@/lib/config";
import type { ReactNode } from "react";

/** Plain company page shell (About, Contact, Advertise, Changelog, Status). */
export function SimplePage({ eyebrow, title, lede, children }: { eyebrow?: string; title: string; lede?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-[760px] px-5 pb-16 pt-6 lg:pt-14">
      <header className="mb-8 flex flex-col gap-3">
        {eyebrow && <p className="text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">{eyebrow}</p>}
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">{title}</h1>
        {lede && <p className="text-[17px] leading-[26px] text-ink-2 lg:text-[19px] lg:leading-[29px]">{lede}</p>}
      </header>
      <div className="flex flex-col gap-6">{children}</div>
    </div>
  );
}

export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg bg-surface p-5 shadow-1 sm:p-6">
      <h2 className="text-[19px] font-[650] tracking-[-0.015em]">{title}</h2>
      <div className="text-[15px] leading-[23px] text-ink-2 [&_a]:font-semibold [&_a]:text-accent-soft-ink [&_a]:underline [&_a]:underline-offset-[3px]">{children}</div>
    </section>
  );
}

export function DemoNote({ children }: { children: ReactNode }) {
  if (!DEMO_MODE) return null;
  return <p className="rounded-md bg-gold-soft px-4 py-3 text-[14px] leading-5 text-gold">{children}</p>;
}
