import type { Metadata } from "next";
import { SimplePage } from "@/components/web/SimplePage";
import { AmbassadorJourney } from "@/components/partners/AmbassadorJourney";
import { AmbassadorPanel } from "./AmbassadorPanel";

export const metadata: Metadata = {
  title: "Providia Campus Ambassadors",
  description: "Build verified opportunity access on your campus. Complete missions, grow through ambassador levels, unlock rewards, leadership and eligible earning opportunities.",
  robots: { index: true, follow: true },
};

const levels = [
  ["01", "Starter", "Learn the system. Complete your first missions and make verified impact."],
  ["02", "Builder", "Turn outreach into qualified student activation, not empty clicks."],
  ["03", "Operator", "Run repeatable growth. Unlock eligibility for approved earning campaigns."],
  ["04", "Campus Lead", "Lead your campus market and mentor newer ambassadors."],
  ["05", "Regional Lead", "Scale proven playbooks across communities and strategic initiatives."],
];

export default function AmbassadorPage() {
  return (
    <SimplePage eyebrow="Providia Ambassador Network" title="Make opportunity move through your campus." lede="This is a leadership and growth program for people who can turn access into action. Run verified missions, help students discover and prepare for real opportunities, build a measurable impact record and unlock more responsibility as you perform.">
      <div className="flex flex-col gap-8">
        <section className="overflow-hidden rounded-3xl border border-line bg-surface shadow-1">
          <div className="grid gap-8 p-6 md:p-9 lg:grid-cols-[1.15fr_.85fr] lg:items-center">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[.16em] text-accent-soft-ink">Not a referral-link program</p>
              <h2 className="mt-3 max-w-2xl text-[28px] font-[720] leading-tight tracking-[-.03em] md:text-[36px]">Build a track record people can see.</h2>
              <p className="mt-4 max-w-2xl text-[15px] leading-7 text-ink-2">Providia Ambassadors grow through verified impact: qualified student activations, completed campus missions, useful workshops, partnerships and Plus outcomes. Strong performance unlocks recognition, leadership and eligible earning opportunities.</p>
              <div className="mt-5 flex flex-wrap gap-2 text-[12px] font-semibold">
                {['Leadership experience','Measured impact','Mission playbooks','Plus access','Career opportunity alerts'].map(x => <span key={x} className="rounded-full bg-surface-2 px-3 py-2">{x}</span>)}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <div className="rounded-2xl bg-ink p-5 text-ink-inverse"><div className="text-[12px] opacity-70">What matters</div><div className="mt-2 text-[21px] font-[680]">Qualified impact</div><p className="mt-2 text-[13px] leading-5 opacity-80">We reward people who help users actually activate, learn, explore careers and move toward applications.</p></div>
              <div className="rounded-2xl bg-accent-soft p-5 text-accent-soft-ink"><div className="text-[12px] font-medium text-accent-soft-ink">What grows with you</div><div className="mt-2 text-[21px] font-[680]">Access + responsibility</div><p className="mt-2 text-[13px] leading-5">Higher levels unlock advanced resources, earning eligibility, leadership tracks and priority consideration for matching partner opportunities.</p></div>
            </div>
          </div>
        </section>

        <section>
          <div className="mb-4"><p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-3">Progression</p><h2 className="mt-1 text-[24px] font-[700]">Start small. Earn the next level.</h2></div>
          <div className="grid gap-3 md:grid-cols-5">{levels.map(([n,name,copy]) => <article key={name} className="rounded-2xl border border-line bg-surface p-4"><div className="text-[11px] font-semibold text-accent-soft-ink">{n}</div><h3 className="mt-2 font-[680]">{name}</h3><p className="mt-2 text-[12px] leading-5 text-ink-3">{copy}</p></article>)}</div>
        </section>

        <AmbassadorJourney />

        <section className="grid gap-4 md:grid-cols-3">
          <article className="rounded-2xl border border-line bg-surface p-5"><h3 className="font-[680]">Run missions</h3><p className="mt-2 text-[13px] leading-6 text-ink-2">Host a Scholarship Discovery Night, run a readiness workshop, publish a useful campus opportunity roundup or create a career-office introduction.</p></article>
          <article className="rounded-2xl border border-line bg-surface p-5"><h3 className="font-[680]">Unlock rewards</h3><p className="mt-2 text-[13px] leading-6 text-ink-2">Progress can unlock Plus access, badges, impact certificates, advanced training, eligible commissions and leadership tracks.</p></article>
          <article className="rounded-2xl border border-line bg-surface p-5"><h3 className="font-[680]">Build career proof</h3><p className="mt-2 text-[13px] leading-6 text-ink-2">Your work can become verified leadership evidence. Matching partner, internship and industry opportunities may also be surfaced when real inventory exists; placement is never guaranteed.</p></article>
        </section>

        <AmbassadorPanel />

        <section className="rounded-2xl bg-surface-2 p-5 text-[13px] leading-6 text-ink-2">
          <strong className="text-ink">How selection works:</strong> we review community credibility, motivation and your first-30-day plan. Approval is not based on follower count alone. Once approved, Providia emails your application address with a direct link to your ambassador workspace and your first missions.
        </section>
      </div>
    </SimplePage>
  );
}
