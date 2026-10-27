"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BookOpenCheck, Check, Globe2, Route, SearchCheck, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { GuidingStar, OpenArc, ProvidiaPath } from "@/components/brand/BrandPrimitives";
import { MatchRing, type MatchReason } from "@/components/brand/MatchRing";
import { CountryChips, FinalCta, OpenNow, SafetySection, TrustStrip } from "./Sections";

interface DemoContext {
  id: string;
  label: string;
  education: string;
  examples: Array<{ destination: string; score: number }>;
}

const DEMO_CONTEXTS: DemoContext[] = [
  { id: "worldwide", label: "Worldwide", education: "Choose the education system you actually use", examples: [{ destination: "Germany", score: 94 }, { destination: "Singapore", score: 91 }, { destination: "United Kingdom", score: 87 }] },
  { id: "india-cbse", label: "India · CBSE", education: "CBSE · Class XII · percentage/grades", examples: [{ destination: "Germany", score: 96 }, { destination: "Singapore", score: 91 }, { destination: "United Kingdom", score: 88 }] }, // globalization-allow: intentional education-context demo
  { id: "nigeria-waec", label: "Nigeria · WAEC", education: "WAEC/WASSCE · relevant evidence only", examples: [{ destination: "Canada", score: 93 }, { destination: "Germany", score: 89 }, { destination: "United Kingdom", score: 86 }] }, // globalization-allow: intentional education-context demo
  { id: "uk-alevel", label: "UK · A-levels", education: "A levels · subject/grade context", examples: [{ destination: "Singapore", score: 92 }, { destination: "Germany", score: 89 }, { destination: "United States", score: 84 }] },
  { id: "us-gpa", label: "US · GPA", education: "GPA · SAT/ACT only when an opportunity asks", examples: [{ destination: "Canada", score: 92 }, { destination: "Germany", score: 90 }, { destination: "United Kingdom", score: 86 }] },
  { id: "ib", label: "International · IB", education: "IB Diploma · independent of nationality", examples: [{ destination: "Netherlands", score: 95 }, { destination: "Singapore", score: 90 }, { destination: "Canada", score: 88 }] },
];

const MATCH_REASONS: MatchReason[] = [
  { label: "Your study level matches.", status: "met" },
  { label: "This opportunity accepts applicants with your profile.", status: "met" },
  { label: "Your field is eligible.", status: "met" },
  { label: "Funding meets your preference.", status: "met" },
  { label: "English-language evidence is still required.", status: "attention" },
];

export function GlobalLanding() {
  const [contextId, setContextId] = useState("worldwide");
  const context = DEMO_CONTEXTS.find((item) => item.id === contextId) ?? DEMO_CONTEXTS[0]!;

  return (
    <>
      <section className="mx-auto grid max-w-[1440px] items-center gap-10 px-5 pb-14 pt-10 lg:grid-cols-[1.02fr_.98fr] lg:gap-16 lg:px-[120px] lg:pb-24 lg:pt-24">
        <div className="flex flex-col items-start gap-6">
          <span className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-2 text-[13px] font-bold tracking-[0.05em] text-accent-soft-ink">
            <Globe2 aria-hidden className="size-4" strokeWidth={1.8} /> ONE WORLD. YOUR PATH.
          </span>
          <h1 className="max-w-[760px] text-[46px] font-[780] leading-[.98] tracking-[-0.055em] sm:text-[64px] lg:text-[82px]">
            Opportunities that fit you. Wherever you’re starting from.
          </h1>
          <p className="max-w-[640px] text-[18px] leading-7 text-ink-2 lg:text-[21px] lg:leading-8">
            Verified scholarships, funding and career opportunities matched to your education, goals and eligibility — with the reasons visible.
          </p>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Button href="/signup" iconRight={<ArrowRight aria-hidden />} className="h-[58px] w-full sm:w-auto">Find my matches</Button>
            <Button href="/scholarships" variant="secondary" className="h-[58px] w-full sm:w-auto">Explore worldwide</Button>
          </div>
          <p className="flex items-center gap-2 text-[14px] font-medium text-ink-3">
            <GuidingStar className="size-4 text-accent-soft-ink" /> Checked against official sources.
          </p>
        </div>

        <OpenArc className="min-h-[520px] p-5 sm:p-8 lg:min-h-[590px]">
          <div className="relative z-10 flex h-full min-w-0 flex-col gap-5">
            <div className="flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-ink-3">Example context</p>
                <p className="mt-1 break-words text-[18px] font-bold">Computer Science · Undergraduate</p>
              </div>
              <span className="max-w-full rounded-full bg-accent-soft px-3 py-1.5 text-[12px] font-bold text-accent-soft-ink">Worldwide by default</span>
            </div>
            <ProvidiaPath className="h-24 w-full text-accent-soft-ink" title="Providia Path connecting education context to opportunity matches" />
            <div className="min-w-0 rounded-[26px] bg-bg p-4 shadow-[inset_0_0_0_1px_var(--pv-line)]">
              <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-ink-3">Education context</p>
              <p className="mt-1 break-words text-[17px] font-semibold">{context.label}</p>
              <p className="mt-1 break-words text-[14px] text-ink-2">{context.education}</p>
            </div>
            <ul className="grid min-w-0 gap-3" aria-label="Illustrative destination matches">
              {context.examples.map((item, index) => (
                <li key={item.destination} className="flex min-w-0 flex-col items-start gap-2 rounded-[22px] bg-surface-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-8 shrink-0 place-content-center rounded-full bg-accent-soft text-[12px] font-bold text-accent-soft-ink">0{index + 1}</span>
                    <span className="min-w-0 break-words font-semibold">{item.destination}</span>
                  </div>
                  <span className="max-w-full break-words tabular text-[15px] font-bold text-accent-soft-ink">{item.score}% example fit</span>
                </li>
              ))}
            </ul>
            <p className="break-words text-[12px] leading-5 text-ink-3">Illustrative preview only. Real match scores use the person’s explicit profile and each opportunity’s requirements.</p>
          </div>
        </OpenArc>
      </section>

      <TrustStrip />

      <section aria-labelledby="education-understood" className="mx-auto max-w-[1440px] px-5 py-16 lg:px-[120px] lg:py-24">
        <div className="grid items-start gap-10 lg:grid-cols-[.82fr_1.18fr] lg:gap-20">
          <div className="lg:sticky lg:top-24">
            <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink">Your education, understood</p>
            <h2 id="education-understood" className="mt-3 text-[38px] font-[760] leading-[1.05] tracking-[-0.045em] lg:text-[56px]">The brand stays global. The questions get specific.</h2>
            <p className="mt-5 max-w-[560px] text-[17px] leading-7 text-ink-2">Providia separates where you are, what qualification you use and where you want to go. It asks for an exam only when that evidence actually matters.</p>
          </div>
          <div className="rounded-[32px] border border-line bg-surface p-5 sm:p-7">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Preview education contexts">
              {DEMO_CONTEXTS.map((item) => (
                <button key={item.id} type="button" onClick={() => setContextId(item.id)} aria-pressed={context.id === item.id} className={`min-h-11 rounded-full px-4 text-[14px] font-semibold transition-[background-color,color,transform] duration-160 active:scale-[.97] ${context.id === item.id ? "bg-ink text-bg" : "bg-surface-2 text-ink-2 hover:text-ink"}`}>
                  {item.label}
                </button>
              ))}
            </div>
            <div className="mt-7 grid gap-5 sm:grid-cols-2">
              <div className="rounded-[24px] bg-bg p-5">
                <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-ink-3">Providia understands</p>
                <p className="mt-2 text-[20px] font-bold">{context.education}</p>
                <p className="mt-3 text-[14px] leading-6 text-ink-2">Country can narrow useful choices. It never forces one education system, grading scheme or entrance exam.</p>
              </div>
              <div className="rounded-[24px] bg-accent-soft p-5">
                <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink">What stays fixed</p>
                <ul className="mt-3 grid gap-2 text-[14px] text-ink-2">
                  {["Providia Green", "Path and Open Arc", "Guiding Star", "Match Ring", "Trust language", "Interaction behavior"].map((item) => <li key={item} className="flex items-center gap-2"><Check aria-hidden className="size-4 text-accent-soft-ink" />{item}</li>)}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="why-fit" className="px-3 py-8 sm:px-5 lg:px-[120px] lg:py-12">
        <div className="pv-night mx-auto grid max-w-[1200px] gap-10 rounded-[34px] p-6 sm:p-10 lg:grid-cols-[.8fr_1.2fr] lg:items-center lg:gap-20 lg:rounded-[44px] lg:p-16">
          <MatchRing score={94} label="match" reasons={MATCH_REASONS} />
          <div>
            <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink">Why this fits you</p>
            <h2 id="why-fit" className="mt-3 text-[38px] font-[760] leading-[1.05] tracking-[-0.045em] lg:text-[54px]">A score you can inspect, not an AI magic number.</h2>
            <p className="mt-5 text-[17px] leading-7 text-ink-2">Every percentage is paired with the criteria that support it and the evidence still missing. When Providia cannot justify precision, the interface should say so.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="verified-not-listed" className="mx-auto max-w-[1440px] px-5 py-16 lg:px-[120px] lg:py-24">
        <div className="grid min-w-0 gap-8 lg:grid-cols-2 lg:gap-16">
          <div className="min-w-0">
            <div className="inline-flex max-w-full items-center gap-2 text-[13px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink"><GuidingStar className="size-4 shrink-0" /> Verified, not just listed</div>
            <h2 id="verified-not-listed" className="mt-3 break-words text-[38px] font-[760] leading-[1.05] tracking-[-0.045em] lg:text-[54px]">Trust has a visible chain of evidence.</h2>
            <p className="mt-5 max-w-[600px] break-words text-[17px] leading-7 text-ink-2">Providia distinguishes a confirmed official source from information that still needs checking. Sponsored placement never borrows the verification star.</p>
          </div>
          <div className="grid min-w-0 gap-3">
            {[
              { icon: SearchCheck, title: "Official source", body: "The listing links back to the authoritative page." },
              { icon: ShieldCheck, title: "Verification state", body: "You can see whether Providia confirmed the relevant facts and when." },
              { icon: BookOpenCheck, title: "What changed", body: "Important changes are explained rather than silently overwritten." },
            ].map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex min-w-0 flex-col gap-3 rounded-[24px] border border-line bg-surface p-5 sm:flex-row sm:gap-4">
                <span className="grid size-11 shrink-0 place-content-center rounded-[16px] bg-accent-soft text-accent-soft-ink"><Icon aria-hidden className="size-5" strokeWidth={1.8} /></span>
                <div className="min-w-0"><h3 className="break-words font-bold">{title}</h3><p className="mt-1 break-words text-[14px] leading-6 text-ink-2">{body}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <OpenNow />

      <section id="how-it-works" aria-labelledby="journey-title" className="mx-auto max-w-[1440px] scroll-mt-24 px-5 py-16 lg:px-[120px] lg:py-24">
        <div className="mx-auto max-w-[800px] text-center">
          <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink">The Providia Path</p>
          <h2 id="journey-title" className="mt-3 text-[38px] font-[760] leading-[1.05] tracking-[-0.045em] lg:text-[54px]">From finding an opportunity to being ready for it.</h2>
        </div>
        <ProvidiaPath className="mt-9 h-20 w-full text-accent-soft-ink" title="Discover, Match, Prepare, Apply, Track, Grow" />
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {["Discover", "Match", "Prepare", "Apply", "Track", "Grow"].map((step, index) => <li key={step} className="rounded-[20px] bg-surface p-4 text-center shadow-[inset_0_0_0_1px_var(--pv-line)]"><span className="tabular text-[11px] font-bold text-ink-3">0{index + 1}</span><p className="mt-1 font-bold">{step}</p></li>)}
        </ol>
        <div className="mt-7 text-center"><Link href="/signup" className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent-soft-ink hover:underline">Build my path <ArrowRight aria-hidden className="size-4" /></Link></div>
      </section>

      <CountryChips />
      <SafetySection />
      <FinalCta />
    </>
  );
}
