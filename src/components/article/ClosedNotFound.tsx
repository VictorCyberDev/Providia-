"use client";
import { CalendarX2, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { OpportunityCard } from "@/components/opportunity/OpportunityCard";
import { similarOpen } from "@/components/home/derive";
import { useHydrated, useStore, type State } from "@/lib/store";

const selUser = (s: State) => s.user;

/** 404 for an expired or unknown opportunity URL (Errors 17.1): "This scholarship may have closed". */
export function ClosedNotFound({ mode }: { mode: "public" | "app" }) {
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const similar = similarOpen(null, 3);
  const explore = mode === "app" ? "/app/explore" : "/scholarships";
  const base = mode === "app" ? "/app/s" : "/s";

  return (
    <div className={mode === "public" ? "mx-auto flex w-full max-w-[560px] flex-col gap-6 px-5 pb-20 pt-12 sm:px-6 lg:pt-20" : "mx-auto flex max-w-[560px] flex-col gap-6 pt-8"}>
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="grid size-[72px] place-items-center rounded-[24px] bg-surface-2 text-ink-2">
          <CalendarX2 aria-hidden className="size-8" />
        </span>
        <h1 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink">This scholarship may have closed</h1>
        <p className="text-[16px] leading-[23px] text-ink-3">The page you followed has moved or the deadline passed. Here are similar ones still open.</p>
      </div>

      <form action={explore} method="get" role="search" className="relative">
        <label htmlFor="nf-q" className="sr-only">
          Search scholarships
        </label>
        <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-3" />
        <input
          id="nf-q"
          name="q"
          type="search"
          placeholder="Search scholarships"
          className="h-12 w-full rounded-[14px] bg-surface-2 pl-11 pr-4 text-[16px] text-ink outline-none placeholder:text-ink-3 focus:shadow-[0_0_0_3px_var(--pv-focus)]"
        />
      </form>

      <div className="flex flex-col gap-3">
        {similar.slice(0, 1).map((o) => (
          <OpportunityCard key={o.id} o={o} href={`${base}/${o.slug}`} compact showMatch={hydrated && Boolean(user)} />
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <Button href={explore} block>
          See {similar.length} similar open ones
        </Button>
        <Button href={mode === "app" ? "/app" : "/"} variant="text" block>
          Go home
        </Button>
      </div>
    </div>
  );
}
