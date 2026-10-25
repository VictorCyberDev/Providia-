import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A compact, honest empty (or unavailable) note: say why it is empty, then offer ONE next step. Used inside a Section; the full-page
 * StateView stays for whole screens. Never a placeholder: the text states a real fact about the learner's state.
 */
export function Empty({ title, body, action, tone = "neutral", className }: { title: string; body?: ReactNode; action?: { href: string; label: string } | null; tone?: "neutral" | "warning"; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1", className)} data-tone={tone}>
      <p className="text-[16px] font-[600] leading-[22px] text-ink">{title}</p>
      {body && <p className="text-[15px] leading-[21px] text-ink-3">{body}</p>}
      {action && (
        <p className="mt-2">
          <Link href={action.href} className="inline-flex min-h-11 items-center text-[15px] font-[600] text-accent-soft-ink hover:underline">
            {action.label}
          </Link>
        </p>
      )}
    </div>
  );
}
