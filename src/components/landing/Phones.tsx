/**
 * HTML/CSS phone mockups for the landing page (LandingDesktop board). Built from
 * tokens so they follow light/dark. Illustrations only: each phone is one image to
 * assistive tech (role="img" + a label); nothing inside is interactive.
 * Titles come from the fictional sample data in src/data.
 */
import type { ReactNode } from "react";
import { Bell, Check, CircleAlert, Clock, FileText, Lock, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

// Illustrations only: generic example listings (no real programme), so no invented numbers attach to a real provider.
const DELTA_TITLE = "Engineering Master’s Award 2027";
const DELTA_SHORT = "Engineering Master’s Award";
const DELTA_SUMMARY = "Full tuition and a living stipend for engineering graduates from Nigeria. Two references and a personal statement.";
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

function Ring({ value, size, stroke, label }: { value: number; size: number; stroke: number; label: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pv-surface-2)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pv-accent)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <span className="tabular absolute font-bold tracking-[-0.02em]" style={{ fontSize: size * 0.25 }}>
        {label}
      </span>
    </span>
  );
}

function MiniFill({ value, tone = "accent" }: { value: number; tone?: "accent" | "warning" }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
      <span className={cn("block h-full rounded-full", tone === "accent" ? "bg-accent" : "bg-warning")} style={{ width: `${value}%` }} />
    </span>
  );
}

function Verified() {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-soft-ink">
      <ShieldCheck className="size-3" strokeWidth={2} /> Verified
    </span>
  );
}

/** Hero back phone: the Home screen (one focus panel, then picks). */
export function HomeScreen() {
  return (
    <Phone size="sm" label="Providia home screen: an engineering master’s award closes in 6 days and you are 80% ready, with two verified picks at 94% and 88%.">
      <span className="text-[11px] text-ink-3">Thursday, 24 September</span>
      <span className="-mt-2 text-[22px] font-[720] tracking-[-0.03em]">Good morning, Chidera</span>
      <div className="mt-1 flex flex-col gap-2 rounded-lg bg-surface p-3.5 shadow-1">
        <span className="flex items-center gap-1 text-[11px] font-semibold text-warning">
          <Clock className="size-3" strokeWidth={2} /> Closes in 6 days
        </span>
        <span className="text-[15px] font-[650] leading-5 tracking-[-0.01em]">{DELTA_SHORT}</span>
        <MiniFill value={80} />
        <span className="text-[11px] text-ink-3">80% ready · Next: ask for a letter</span>
      </div>
      <span className="mt-2 text-[14px] font-[650]">Picked for you</span>
      <div className="flex flex-col divide-y divide-line rounded-lg bg-surface shadow-1">
        <MiniRow score={94} title={DELTA_SHORT + " Scholarship"} />
        <MiniRow score={88} title={CREST_TITLE} />
      </div>
    </Phone>
  );
}

function MiniRow({ score, title }: { score: number; title: string }) {
  return (
    <div className="flex flex-col gap-1 px-3.5 py-3">
      <div className="flex items-center justify-between">
        <Verified />
        <span className="tabular text-[11px] font-semibold text-ink-3">{score}%</span>
      </div>
      <span className="text-[13px] font-[650] leading-[17px]">{title}</span>
    </div>
  );
}

/** Hero front phone: the article with the Providia Insight box. */
export function ArticleScreen() {
  return (
    <Phone size="sm" label="Scholarship article: verified by Providia, full tuition and a yearly stipend, with a Providia Insight saying you have 3 of 4 documents." className="rounded-[46px]">
      <span className="text-[22px] font-[720] tracking-[-0.03em]">Master’s Award</span>
      <div className="flex gap-1.5">
        <MiniBadge icon={<ShieldCheck />}>Verified by Providia</MiniBadge>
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

function StoryCard({ score, title, summary, days, isNew }: { score: number; title: string; summary: string; days: number; isNew?: boolean }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-surface p-4 shadow-1">
      <div className="flex items-center gap-2.5">
        <Verified />
        {isNew && <span className="text-[11px] font-semibold text-info">New</span>}
        <span className="flex-1" />
        <span className="tabular text-[12px] font-semibold text-ink-3">{score}%</span>
      </div>
      <span className="text-[17px] font-[650] leading-[22px] tracking-[-0.015em]">{title}</span>
      <span className="line-clamp-2 text-[14px] leading-5 text-ink-3">{summary}</span>
      <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
        <span className={cn("inline-flex items-center gap-1", days <= 14 && "font-semibold text-warning")}>
          {days <= 14 && <Clock className="size-3" strokeWidth={2} />}
          {days} days left
        </span>
        · Nigeria
      </span>
    </div>
  );
}

/** 01 · FIND */
export function ExploreScreen() {
  return (
    <Phone label="Explore screen with Local, Africa and Global tabs, showing two verified local scholarships.">
      <span className="text-[22px] font-[720] tracking-[-0.03em]">Explore</span>
      <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-surface-2 p-1 text-[14px] font-semibold">
        <span className="grid h-[38px] place-items-center rounded-[10px] bg-surface shadow-1">Local</span>
        <span className="grid h-[38px] place-items-center text-ink-3">Africa</span>
        <span className="grid h-[38px] place-items-center text-ink-3">Global</span>
      </div>
      <StoryCard score={94} title={DELTA_TITLE} summary={DELTA_SUMMARY} days={6} isNew />
      <StoryCard score={88} title={CREST_TITLE} summary={CREST_SUMMARY} days={18} />
    </Phone>
  );
}

/** 02 · MATCH — "Why 94%" */
export function MatchScreen() {
  const rows: Array<{ label: string; ok: boolean }> = [
    { label: "Level: undergraduate", ok: true },
    { label: "Course: engineering", ok: true },
    { label: "CGPA 4.21 ≥ 3.5", ok: true },
    { label: "Federal university", ok: true },
    { label: "Letter from lecturer", ok: false },
  ];
  return (
    <Phone label="Why 94%: level, course, CGPA and university all match; a letter from a lecturer is still missing.">
      <span className="text-[22px] font-[720] tracking-[-0.03em]">Why 94%</span>
      <div className="flex justify-center py-2.5">
        <Ring value={94} size={130} stroke={12} label="94%" />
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
    { icon: <Clock strokeWidth={1.8} />, tone: "text-warning", title: "Master’s Award closes in 6 days", sub: "You’re 80% ready" },
    { icon: <Bell strokeWidth={1.8} />, tone: "text-accent-soft-ink", title: "2 new 85%+ matches", sub: "STEM Undergraduate Bursary…" },
    { icon: <FileText strokeWidth={1.8} />, tone: "text-accent-soft-ink", title: "Routine ran", sub: "Opened your draft at 7 pm" },
  ];
  return (
    <Phone label="Today: a deadline reminder, two new matches, and a routine that opened your draft at 7 pm.">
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
        <Lock strokeWidth={1.8} className="size-3.5" /> Quiet hours 10 pm – 7 am · Never SMS
      </div>
    </Phone>
  );
}
