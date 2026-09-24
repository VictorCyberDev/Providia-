import type { Metadata } from "next";
import { Compass, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SystemPage } from "@/components/system/SystemPage";

export const metadata: Metadata = { title: "Page not found" };

/** 17.2 — generic 404. The "may have closed" variant for /s/* lives in the article routes. */
export default function NotFound() {
  return (
    <SystemPage
      icon={<Compass strokeWidth={1.8} />}
      title="We couldn’t find that page"
      body="The link may be old or mistyped."
      actions={
        <>
          <Button href="/" block>
            Go to Home
          </Button>
          <Button href="/scholarships" variant="text" block>
            Browse scholarships
          </Button>
        </>
      }
    >
      <form action="/scholarships" method="get" role="search" className="relative">
        <label htmlFor="nf-q" className="sr-only">
          Search scholarships
        </label>
        <Search aria-hidden strokeWidth={1.8} className="pointer-events-none absolute left-3.5 top-1/2 size-[19px] -translate-y-1/2 text-ink-3" />
        <input
          id="nf-q"
          name="q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="Search scholarships"
          className="h-[50px] w-full rounded-[14px] border-[1.5px] border-line bg-surface pl-11 pr-24 text-base text-ink placeholder:text-ink-3 focus:border-accent focus:shadow-[0_0_0_4px_var(--pv-accent-soft)] focus-visible:outline-none"
        />
        <button type="submit" className="absolute right-1.5 top-1/2 h-10 -translate-y-1/2 rounded-[10px] px-3 text-[15px] font-semibold text-accent-soft-ink hover:bg-accent-soft">
          Search
        </button>
      </form>
    </SystemPage>
  );
}
