"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, CircleHelp, ExternalLink, Lightbulb, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import type { MatchResult, Opportunity } from "@/data";
import { cn } from "@/lib/cn";
import { useStore, type State } from "@/lib/store";
import { requirementShort, type ArticleContent } from "./content";

const selVault = (s: State) => s.vault;
const selCgpa = (s: State) => s.profile.cgpa;

/**
 * PROVIDIA INSIGHT (n4): the public, signed-out variant only LISTS what you'll need;
 * the signed-in variant maps the requirements to the person's own Vault.
 */
export function Insight({ o, c, signedIn }: { o: Opportunity; c: ArticleContent; signedIn: boolean }) {
  const vault = useStore(selVault);
  const cgpa = useStore(selCgpa);
  const docs = o.requirements.filter((r) => r.doc !== "statement");

  if (!o.requirements.length) {
    return (
      <aside className="rounded-[22px] bg-accent-soft p-[18px] lg:rounded-[28px] lg:p-7">
        <InsightLabel>PROVIDIA INSIGHT</InsightLabel>
        <p className="mt-2 text-[16px] leading-[23px] text-ink">We haven’t confirmed the document list yet. Check the official page before you prepare anything.</p>
      </aside>
    );
  }

  if (!signedIn) {
    return (
      <aside aria-label="Providia insight" className="grid gap-5 rounded-[22px] bg-accent-soft p-[18px] lg:grid-cols-2 lg:gap-6 lg:rounded-[28px] lg:p-7">
        <div className="flex flex-col gap-2.5">
          <InsightLabel>PROVIDIA INSIGHT</InsightLabel>
          <span className="text-[19px] font-bold leading-[25px] tracking-[-0.02em] text-ink lg:text-[22px] lg:leading-[28px]">What you’ll need, mapped to your Vault</span>
          <span className="text-[15px] leading-[22px] text-ink-2">
            <Link href="/login" className="font-semibold text-accent-soft-ink underline underline-offset-2">
              Log in
            </Link>{" "}
            to see which you already have. Most applicants take one evening; referees need about 5 days.
          </span>
        </div>
        <ol className="flex flex-col gap-2.5 text-[16px] text-ink">
          {o.requirements.map((r, i) => (
            <li key={r.doc + i} className="flex items-center gap-2.5">
              <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-[12px] font-bold">
                {i + 1}
              </span>
              {requirementShort(r)}
            </li>
          ))}
        </ol>
      </aside>
    );
  }

  const rows = docs.map((r) => {
    const have = vault.some((d) => d.type === r.doc);
    let label = r.label;
    if (r.doc === "cgpa-slip" && cgpa && r.min?.cgpa) label = `CGPA ${cgpa.value.toFixed(2)} (min. ${r.min.cgpa})`;
    else if (r.doc === "recommendation") label = "1 recommendation letter";
    else label = label.replace(/^(Latest|One|A) /, "").replace(/^./, (m) => m.toUpperCase());
    return { key: r.doc, label, have };
  });
  const got = rows.filter((r) => r.have).length;

  return (
    <aside aria-label="Providia insight for you" className="flex flex-col gap-3 rounded-[22px] bg-accent-soft p-[18px] lg:rounded-[28px] lg:p-7">
      <InsightLabel>PROVIDIA INSIGHT · FOR YOU</InsightLabel>
      <span className="text-[17px] font-[650] leading-[23px] text-ink lg:text-[20px] lg:leading-[26px]">
        You already have {got} of {rows.length} documents in your Vault.
      </span>
      <ul className="flex flex-col gap-2 text-[15px]">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2.5">
            <span aria-hidden className={cn("grid size-[22px] shrink-0 place-items-center rounded-full", r.have ? "bg-accent text-accent-ink" : "bg-warning-soft text-warning")}>
              {r.have ? <Check className="size-3.5" strokeWidth={3} /> : <TriangleAlert className="size-3" strokeWidth={2.4} />}
            </span>
            <span className={cn(r.have ? "font-[450] text-ink" : "font-[650] text-warning")}>{r.label}</span>
            <span className="sr-only">{r.have ? "— in your Vault" : "— still needed"}</span>
          </li>
        ))}
      </ul>
      {c.insight && (
        <span className="text-[14px] leading-5 text-ink-2">
          <b className="font-semibold text-ink">Common mistake:</b> {c.insight.commonMistake} <b className="font-semibold text-ink">Typical timeline:</b> {c.insight.typicalTimeline}
        </span>
      )}
      <Link href="/app/vault" className="inline-flex min-h-11 items-center self-start text-[15px] font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
        Open your Vault
      </Link>
    </aside>
  );
}

function InsightLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-[13px] font-bold tracking-[0.03em] text-accent-soft-ink">
      <Lightbulb aria-hidden className="size-4" />
      {children}
    </span>
  );
}

/** "Why 94%" (n20): the match score is never a black box. Signed-in only. */
export function WhyMatch({ match }: { match: MatchResult }) {
  return (
    <section id="why" aria-labelledby="why-h" className="scroll-mt-24 rounded-[22px] bg-surface p-[18px] shadow-1 lg:p-6">
      <h2 id="why-h" className="text-[17px] font-[650] text-ink">
        Why {match.score}% match
      </h2>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {match.checks.map((ch) => (
          <li key={ch.label} className="flex items-center gap-2.5 text-[15px] text-ink-2">
            <span
              aria-hidden
              className={cn(
                "grid size-[22px] shrink-0 place-items-center rounded-full",
                ch.ok === true ? "bg-accent-soft text-accent-soft-ink" : ch.ok === false ? "bg-surface-3 text-ink-2" : "bg-info-soft text-info",
              )}
            >
              {ch.ok === true ? <Check className="size-3.5" strokeWidth={3} /> : ch.ok === false ? <X className="size-3.5" strokeWidth={3} /> : <CircleHelp className="size-3.5" />}
            </span>
            <span>
              {ch.label}
              <span className="sr-only">{ch.ok === true ? " — you meet this" : ch.ok === false ? " — you don’t meet this" : " — add it to your profile"}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[13px] leading-[18px] text-ink-3">
        Based on the profile you typed. It’s a guide, not a decision.{" "}
        <Link href="/app/me" className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
          Update profile
        </Link>
      </p>
    </section>
  );
}

/** ON THIS PAGE, with the section in view highlighted. */
export function Toc({ items }: { items: Array<{ id: string; label: string }> }) {
  const [active, setActive] = useState(items[0]?.id);
  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => Boolean(e));
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActive(vis.target.id);
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [items]);
  return (
    <nav aria-label="On this page" className="flex flex-col gap-1 rounded-[22px] bg-surface px-6 py-5 text-[15px]">
      <span className="mb-1.5 text-[12px] font-bold tracking-[0.04em] text-ink-3">ON THIS PAGE</span>
      {items.map((i) => (
        <a
          key={i.id}
          href={`#${i.id}`}
          aria-current={active === i.id ? "location" : undefined}
          className={cn("flex min-h-9 items-center hover:text-ink", active === i.id ? "font-[650] text-accent-soft-ink" : "font-medium text-ink-2")}
        >
          {i.label}
        </a>
      ))}
    </nav>
  );
}

/** "You're leaving Providia" confirm before opening the (fictional) official page. */
export function LeaveSheet({ open, onClose, url, provider }: { open: boolean; onClose: () => void; url: string; provider: string }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="You’re leaving Providia"
      description={`The official page from ${provider} opens in a new tab. We don’t control it. We never charge to apply, and neither should they.`}
      size="sm"
      footer={
        <div className="flex flex-col gap-2">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer external"
            onClick={onClose}
            className="inline-flex h-[54px] items-center justify-center gap-2.5 rounded-md bg-accent px-[22px] text-[17px] font-semibold text-accent-ink shadow-accent transition-transform active:scale-[0.97]"
          >
            Continue to official site
            <ExternalLink aria-hidden className="size-5" />
          </a>
          <Button variant="text" block onClick={onClose}>
            Stay on Providia
          </Button>
        </div>
      }
    >
      <p className="mt-1 break-all rounded-md bg-surface-2 px-3.5 py-3 font-mono text-[14px] text-ink-2">{url}</p>
      <p className="mt-3 text-[13px] leading-[18px] text-ink-3">Check the address matches the provider before you enter anything.</p>
    </Sheet>
  );
}
