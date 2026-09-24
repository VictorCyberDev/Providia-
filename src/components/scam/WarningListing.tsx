"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { CircleX, EyeOff, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SampleTag } from "@/components/ui/Badge";
import { toast } from "@/components/ui/Toast";
import { SCAM_SIGNALS, type Opportunity, type ScamSignalId } from "@/data";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { setState, useStore, type State } from "@/lib/store";
import { ArticleTopBar } from "@/components/article/ArticleTopBar";

const selHidden = (s: State) => s.hidden;

function reasonTitle(id: ScamSignalId, o: Opportunity): string {
  if (id === "asks-payment") {
    const amt = o.summary.match(/[₦$£€]\s?[\d,]+/)?.[0];
    return amt ? `Asks for a ${amt} fee to apply` : SCAM_SIGNALS[id].label;
  }
  if (id === "guarantees-win") return "Promises a guaranteed award";
  if (id === "not-listed-elsewhere") return "Not listed on any official site";
  return SCAM_SIGNALS[id].label;
}

/**
 * Warning listing (Scam Shield 9.1): replaces the article for trust "warning".
 * Leads with plain reasons; NO Apply/Start button and NO ads anywhere near it.
 */
export function WarningListing({ o, mode }: { o: Opportunity; mode: "public" | "app" }) {
  const router = useRouter();
  const calm = useCalmMotion();
  const hidden = useStore(selHidden).includes(o.id);
  const n = o.scamSignals.length;
  const checkHref = mode === "app" ? "/app/check" : "/check";

  useEffect(() => {
    haptic("warning");
  }, []);

  const hide = () => {
    setState((s) => ({ ...s, hidden: s.hidden.includes(o.id) ? s.hidden : [o.id, ...s.hidden] }));
    toast("Hidden. You won’t see it in your feed.", {
      tone: "info",
      action: { label: "Undo", onClick: () => setState((s) => ({ ...s, hidden: s.hidden.filter((x) => x !== o.id) })) },
    });
    router.push(mode === "app" ? "/app/explore" : "/scholarships");
  };

  return (
    <div className={cn(mode === "public" && "mx-auto w-full max-w-[720px] px-5 pb-40 pt-6 sm:px-6 lg:pb-20 lg:pt-10", mode === "app" && "mx-auto max-w-[720px] pb-36 lg:pb-10")}>
      {mode === "app" && <ArticleTopBar title={o.shortTitle} slug={o.slug} backHref="/app/explore" canSave={false} />}

      <div className="flex flex-col gap-3.5">
        <div role="alert" className="flex flex-col gap-2.5 rounded-lg bg-danger-soft p-4">
          <span className="flex items-center gap-2 text-[15px] font-bold text-danger">
            <TriangleAlert aria-hidden className="size-5" strokeWidth={2.2} />
            Warning: likely scam
          </span>
          <span className="text-[15px] leading-[21px] text-ink">
            We found {n} red {n === 1 ? "flag" : "flags"}. A person on our team is reviewing it. Don’t pay or share bank details.
          </span>
        </div>

        <motion.h1
          layoutId={calm ? undefined : `opp-title-${o.slug}`}
          transition={{ layout: { type: "spring", stiffness: 380, damping: 32 } }}
          className="text-[26px] font-[720] leading-[31px] tracking-[-0.03em] text-ink lg:text-[34px] lg:leading-[40px]"
        >
          {o.title}
        </motion.h1>

        <ul aria-label="Why we flagged it" className="flex flex-col overflow-hidden rounded-[20px] bg-surface shadow-1">
          {o.scamSignals.map((id, i) => (
            <li key={id} className={cn("flex gap-3 px-4 py-3.5", i > 0 && "hairline-t")}>
              <CircleX aria-hidden className="mt-0.5 size-5 shrink-0 text-danger" />
              <span className="flex flex-col gap-0.5">
                <span className="text-[15px] font-[650] text-ink">{reasonTitle(id, o)}</span>
                <span className="text-[13px] leading-[18px] text-ink-3">{SCAM_SIGNALS[id].explain}</span>
              </span>
            </li>
          ))}
        </ul>

        <figure className="rounded-[20px] bg-surface-2 px-4 py-3.5">
          <figcaption className="flex items-center justify-between gap-2 text-[12px] font-bold tracking-[0.04em] text-ink-3">
            WHAT THE LISTING SAYS <SampleTag />
          </figcaption>
          <blockquote className="mt-1.5 text-[15px] leading-[21px] text-ink-2">“{o.summary}”</blockquote>
        </figure>

        <p className="flex items-start gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3 text-[14px] leading-5 text-accent-soft-ink">
          <ShieldCheck aria-hidden className="mt-0.5 size-[18px] shrink-0" />
          <span>
            <b className="font-semibold">Our rule:</b> Providia never asks for payment or bank details to apply, and we flag anyone who does.
          </span>
        </p>

        <p className="px-1 text-[14px] leading-5 text-ink-3">
          Got a message like this?{" "}
          <Link href={checkHref} className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
            Check it with Scam Shield
          </Link>
        </p>

        <div className="hidden lg:block">
          <HideButton hidden={hidden} onHide={hide} />
        </div>
      </div>

      <div
        className={cn(
          "fixed inset-x-0 z-[45] border-t border-line bg-[color-mix(in_srgb,var(--pv-bg)_92%,transparent)] px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-3.5 backdrop-blur-[20px] lg:hidden",
          mode === "app" ? "bottom-[calc(var(--pv-tabbar-h)+env(safe-area-inset-bottom))] pb-3.5" : "bottom-0",
        )}
      >
        <HideButton hidden={hidden} onHide={hide} />
      </div>
    </div>
  );
}

function HideButton({ hidden, onHide }: { hidden: boolean; onHide: () => void }) {
  if (hidden)
    return (
      <p className="flex h-[54px] items-center justify-center gap-2 text-[15px] font-semibold text-ink-3">
        <EyeOff aria-hidden className="size-5" /> Hidden from your feed
      </p>
    );
  return (
    <Button variant="secondary" block icon={<EyeOff />} onClick={onHide}>
      Hide this listing
    </Button>
  );
}
