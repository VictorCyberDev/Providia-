/**
 * HTML/CSS phone mockups for the landing page (LandingDesktop board). Built from
 * tokens so they follow light/dark. Illustrations only: each phone is one image to
 * assistive tech (role="img" + a label); nothing inside is interactive.
 * Titles come from the fictional sample data in src/data.
 */
import type { ReactNode } from "react";
import { Bell, CalendarCheck, Check, CircleAlert, Clock, FileText, Lock, Sparkles, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { FIT_LABEL } from "@/lib/trust-glossary";

// Illustrations only: generic example listings (no real programme), so no invented numbers attach to a real provider.
const DELTA_TITLE = "Engineering Master’s Award 2027";
const DELTA_SHORT = "Engineering Master’s Award";
const DELTA_SUMMARY = "Full tuition and a living stipend for engineering graduates. Two references and a personal statement.";
const CREST_TITLE = "STEM Undergraduate Bursary";
const CREST_SUMMARY = "A yearly bursary for 200–400 level science and engineering students, with a mentoring programme.";

export function Phone({ label, children, className, size = "md" }: { label: string; children: ReactNode; className?: string; size?: "sm" | "md" }) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        "pv-phone relative shrink-0 overflow-hidden text-ink",
        size === "sm" ? "h-[500px] w-[250px] rounded-[40px]" : "h-[560px] w-[300px] rounded-[46px]",
        className,
      )}
    >
      <div aria-hidden className={cn("flex h-full flex-col gap-3", size === "sm" ? "px-4 pt-9" : "px-[18px] pt-11")}>
        {children}
      </div>
    </div>
  );
}

function MiniBadge({ children, tone = "accent", icon }: { children: ReactNode; tone?: "accent" | "neutral" | "warning" | "danger"; icon?: ReactNode }) {
  const t = {
    accent: "bg-accent-soft text-accent-soft-ink",
    neutral: "bg-surface-2 text-ink-2",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger-ink",
  }[tone];
  return <span className={cn("inline-flex h-6 items-center gap-[5px] whitespace-nowrap rounded-full px-[9px] text-[12px] font-semibold [&_svg]:size-[11px]", t)}>{icon}{children}</span>;
}

/** Qualitative fit wording, the same vocabulary as the real app (fitLabel in src/lib/intel/match.ts). Never a number. */
function FitLabel({ children }: { children: string }) {
  return <span className="text-[11px] font-semibold text-accent-soft-ink">{children}</span>;
}

/** Hero back phone: the Home screen (one focus panel, then picks). */
export function HomeScreen() {
  return (
    <Phone size="sm" label="Providia home screen: an example engineering master’s award closes in 6 days with a next step to ask for a letter, and two picked scholarships labelled Strong fit and Good fit.">
      <span className="text-[11px] text-ink-3">Thursday, 24 September</span>
      <span className="-mt-2 text-[22px] font-[720] tracking-[-0.03em]">Good morning, Chidera</span>
      <div className="mt-1 flex flex-col gap-2 rounded-lg bg-surface p-3.5 shadow-1">
        <span className="flex items-center gap-1 text-[11px] font-semibold text-warning">
          <Clock className="size-3" strokeWidth={2} /> Closes in 6 days
        </span>
        <span className="text-[15px] font-[650] leading-5 tracking-[-0.01em]">{DELTA_SHORT}</span>
        <span className="text-[11px] text-ink-3">Next: ask for a letter</span>
      </div>
      <span className="mt-2 text-[14px] font-[650]">Picked for you</span>
      <div className="flex flex-col divide-y divide-line rounded-lg bg-surface shadow-1">
        <MiniRow fit={FIT_LABEL.strong} title={DELTA_SHORT + " Scholarship"} />
        <MiniRow fit={FIT_LABEL.good} title={CREST_TITLE} />
      </div>
    </Phone>
  );
}

function MiniRow({ fit, title }: { fit: string; title: string }) {
  return (
    <div className="flex flex-col gap-1 px-3.5 py-3">
      <FitLabel>{fit}</FitLabel>
      <span className="text-[13px] font-[650] leading-[17px]">{title}</span>
    </div>
  );
}

/** Hero front phone: the article with the Providia Insight box. */
export function ArticleScreen() {
  return (
    <Phone size="sm" label="Example scholarship article: checked 3 days ago, full tuition and a yearly stipend, with a Providia Insight saying you have 3 of 4 documents." className="rounded-[46px]">
      <span className="text-[22px] font-[720] tracking-[-0.03em]">Master’s Award</span>
      <div className="flex gap-1.5">
        <MiniBadge icon={<CalendarCheck />}>Checked 3 days ago</MiniBadge>
      </div>
      <span className="text-[20px] font-[720] leading-[25px] tracking-[-0.02em]">Full tuition and a yearly stipend</span>
      <div className="rounded-md bg-accent-soft p-3 text-[13px] leading-[19px]">
        <b className="text-accent-soft-ink">You have 3 of 4 documents.</b>
        <br />
        <span className="text-ink-2">Only the lecturer’s letter is missing.</span>
      </div>
      <div className="h-2.5 w-[90%] rounded bg-surface-2" />
      <div className="h-2.5 w-[75%] rounded bg-surface-2" />
      <div className="h-2.5 w-[82%] rounded bg-surface-2" />
    </Phone>
  );
}

function StoryCard({ fit, title, summary, days, isNew }: { fit: string; title: string; summary: string; days: number; isNew?: boolean }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-surface p-4 shadow-1">
      <div className="flex items-center gap-2.5">
        <FitLabel>{fit}</FitLabel>
        {isNew && <span className="text-[11px] font-semibold text-info">New</span>}
      </div>
      <span className="text-[17px] font-[650] leading-[22px] tracking-[-0.015em]">{title}</span>
      <span className="line-clamp-2 text-[14px] leading-5 text-ink-3">{summary}</span>
      <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
        <span className={cn("inline-flex items-center gap-1", days <= 14 && "font-semibold text-warning")}>
          {days <= 14 && <Clock className="size-3" strokeWidth={2} />}
          {days} days left
        </span>
        · Local award
      </span>
    </div>
  );
}

/** 01 · FIND */
export function ExploreScreen() {
  return (
    <Phone label="Explore screen with Local, Africa and Global tabs, showing two example scholarships labelled Strong fit and Good fit.">
      <span className="text-[22px] font-[720] tracking-[-0.03em]">Explore</span>
      <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-surface-2 p-1 text-[14px] font-semibold">
        <span className="grid h-[38px] place-items-center rounded-[10px] bg-surface shadow-1">Local</span>
        <span className="grid h-[38px] place-items-center text-ink-3">Africa</span>
        <span className="grid h-[38px] place-items-center text-ink-3">Global</span>
      </div>
      <StoryCard fit={FIT_LABEL.strong} title={DELTA_TITLE} summary={DELTA_SUMMARY} days={6} isNew />
      <StoryCard fit={FIT_LABEL.good} title={CREST_TITLE} summary={CREST_SUMMARY} days={18} />
    </Phone>
  );
}

/** 02 · MATCH: why a scholarship fits, in words. No score. */
export function MatchScreen() {
  const rows: Array<{ label: string; ok: boolean }> = [
    { label: "Level: undergraduate", ok: true },
    { label: "Course: engineering", ok: true },
    { label: "CGPA 4.21 ≥ 3.5", ok: true },
    { label: "Federal university", ok: true },
    { label: "Letter from lecturer", ok: false },
  ];
  return (
    <Phone label="Why this fits: level, course, CGPA and university all match; a letter from a lecturer is still missing.">
      <span className="text-[22px] font-[720] tracking-[-0.03em]">Why this fits</span>
      <div className="flex justify-center py-2.5">
        <span className="inline-flex h-[130px] w-[130px] flex-col items-center justify-center gap-1 rounded-full bg-accent-soft text-accent-soft-ink">
          <span className="text-[22px] font-bold tracking-[-0.02em]">{FIT_LABEL.good}</span>
          <span className="text-[12px] font-medium">Example</span>
        </span>
      </div>
      <div className="flex flex-col divide-y divide-line rounded-lg bg-surface shadow-1">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2.5 px-3.5 py-2.5 text-[14px] font-[560]">
          <span className={cn("grid size-6 shrink-0 place-items-center rounded-full [&_svg]:size-3.5", r.ok ? "bg-accent-soft text-accent-soft-ink" : "bg-warning-soft text-warning")}>
            {r.ok ? <Check strokeWidth={2.4} /> : <CircleAlert strokeWidth={2.2} />}
          </span>
          <span className="flex-1">{r.label}</span>
          {!r.ok && <span className="text-[12px] font-semibold text-warning">Missing</span>}
        </div>
      ))}
      </div>
    </Phone>
  );
}

/** 03 · APPLY WITH AI */
export function StatementScreen() {
  return (
    <Phone label="Statement helper: the AI asks about a problem you solved, you answer in your own words, and a reminder says you review before submitting.">
      <span className="text-[22px] font-[720] tracking-[-0.03em]">Statement</span>
      <div className="rounded-[18px_18px_18px_6px] bg-surface px-3.5 py-3 text-[14px] leading-5">Tell me about a problem you solved with engineering.</div>
      <div className="self-end rounded-[18px_18px_6px_18px] bg-accent px-3.5 py-3 text-[14px] leading-5 text-accent-ink">
        Our hostel lost power every evening, so we built a solar charging station…
      </div>
      <div className="flex items-start gap-2.5 rounded-[14px] bg-warning-soft px-3.5 py-3 text-[14px] leading-5 text-warning">
        <TriangleAlert strokeWidth={1.8} className="mt-0.5 size-4 shrink-0" />
        <b>You review before submitting.</b>
      </div>
      <div className="rounded-md bg-surface p-3.5 text-[14px] leading-[21px] text-ink-2">
        <span className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-ink-3">
          <Sparkles className="size-3.5" strokeWidth={1.8} /> Drafted for you
        </span>
        Every evening at 7 pm, our hostel went dark…
      </div>
    </Phone>
  );
}

/** 04 · GET REMINDED */
export function TodayScreen() {
  const rows = [
    { icon: <Clock strokeWidth={1.8} />, tone: "text-warning", title: "Master’s Award closes in 6 days", sub: "Next: ask for a letter" },
    { icon: <Bell strokeWidth={1.8} />, tone: "text-accent-soft-ink", title: "2 new scholarships for you", sub: "STEM Undergraduate Bursary…" },
    { icon: <FileText strokeWidth={1.8} />, tone: "text-accent-soft-ink", title: "Deadline reminder email", sub: "7 days before, if you switched it on" },
  ];
  return (
    <Phone label="Today: a deadline reminder, two new scholarships, and a reminder email 7 days before a deadline.">
      <span className="text-[22px] font-[720] tracking-[-0.03em]">Today</span>
      <div className="flex flex-col divide-y divide-line rounded-lg bg-surface shadow-1">
      {rows.map((r) => (
        <div key={r.title} className="flex gap-3 px-3.5 py-3">
          <span className={cn("mt-0.5 shrink-0 [&_svg]:size-[18px]", r.tone)}>{r.icon}</span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[14px] font-[650]">{r.title}</span>
            <span className="truncate text-[12px] text-ink-3">{r.sub}</span>
          </span>
        </div>
      ))}
      </div>
      <div className="mt-1 flex items-center gap-2 px-1 text-[12px] font-medium text-ink-3">
        <Lock strokeWidth={1.8} className="size-3.5" /> Reminders in the app and by email · Never SMS
      </div>
    </Phone>
  );
}
