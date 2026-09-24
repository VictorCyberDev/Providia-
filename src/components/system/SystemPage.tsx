import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/ui/Logo";
import { cn } from "@/lib/cn";

/**
 * One calm layout for every system page (Errors board 17.1–17.9, note n8):
 * small wordmark, a tinted icon tile, a specific title, one line of body copy,
 * optional extra content, then ONE primary way forward + a secondary way out.
 * Actions sit in the bottom third on phones; centred on larger screens.
 * No cartoons, no "Oops!".
 *
 * Reusable by other workstreams (e.g. the "may have closed" 404 for /s/*).
 * Works in server and client components.
 */
export interface SystemPageProps {
  /** Lucide icon element, e.g. <Compass />. Rendered decoratively. */
  icon: ReactNode;
  /** "accent" for neutral/helpful states, "warn" for blocked/failed states. Never red. */
  tone?: "accent" | "warn";
  title: ReactNode;
  body: ReactNode;
  /** Extra content between the copy and the actions (search field, list, form…). */
  children?: ReactNode;
  /** Primary action (usually one <Button block />) plus an optional secondary (<Button variant="text" block />). */
  actions?: ReactNode;
  /** Small print under the actions (e.g. a demo note). */
  footnote?: ReactNode;
  /** Home link target for the wordmark. */
  homeHref?: string;
  className?: string;
  /** Rendered as the page's <main> landmark (default true). Set false when nested inside another <main>. */
  asMain?: boolean;
}

export function SystemPage({ icon, tone = "accent", title, body, children, actions, footnote, homeHref = "/", className, asMain = true }: SystemPageProps) {
  const Root = asMain ? "main" : "div";
  return (
    <Root
      id={asMain ? "main" : undefined}
      className={cn("flex min-h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] md:min-h-[calc(100dvh-1.75rem)] flex-col bg-bg px-6 pb-[max(34px,env(safe-area-inset-bottom))] pt-6 md:px-10 md:pt-8", className)}
    >
      <div className="mx-auto mb-0 flex w-full max-w-[440px] md:mx-0 md:mb-8 md:max-w-none">
        <Link href={homeHref} className="-mx-2 inline-flex h-11 items-center rounded-sm px-2" aria-label="Providia home">
          <Wordmark size={17} markClassName="size-[22px]" className="gap-1.5" />
        </Link>
      </div>

      <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col gap-4 md:my-auto md:max-w-[480px] md:flex-none md:rounded-xl md:bg-surface md:p-10 md:shadow-1">
        <div className="min-h-6 flex-1 md:hidden" aria-hidden />
        <span
          className={cn(
            "flex size-16 items-center justify-center rounded-[20px] [&_svg]:size-[30px]",
            tone === "warn" ? "bg-warning-soft text-warning" : "bg-accent-soft text-accent-soft-ink",
          )}
          aria-hidden
        >
          {icon}
        </span>
        <div className="flex flex-col gap-2.5">
          <h1 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em]">{title}</h1>
          <p className="text-base leading-[23px] text-ink-3">{body}</p>
        </div>
        {children}
        {actions && <div className="min-h-6 flex-1 md:min-h-4 md:flex-none" aria-hidden />}
        {actions && <div className="flex flex-col gap-1">{actions}</div>}
        {footnote && <p className="text-center text-[13px] leading-[18px] text-ink-3">{footnote}</p>}
      </div>
    </Root>
  );
}
