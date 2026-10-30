"use client";
/**
 * Logo cold open: once per device with a skip affordance. The landing page is
 * rendered underneath; the overlay only introduces the brand.
 */
import { useEffect } from "react";
import { setState, useHydrated } from "@/lib/store";

const PREPAINT = `(function(){try{var r=document.documentElement;if(r.dataset.coldopen==='done')return;var f=/[?&]coldopen=1(&|$)/.test(location.search);var s=JSON.parse(localStorage.getItem('pv:state:v2')||'{}');if(f||!s.seenColdOpen)r.dataset.coldopen='play';}catch(e){}})();`;

function finish() {
  document.documentElement.dataset.coldopen = "done";
}

export function ColdOpen() {
  const hydrated = useHydrated();

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.coldopen !== "play") return;
    setState((s) => (s.seenColdOpen ? s : { ...s, seenColdOpen: true }));
    const calm = root.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(finish, calm ? 1150 : 2780);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <>
      {!hydrated && <script dangerouslySetInnerHTML={{ __html: PREPAINT }} />}
      <div className="pv-coldopen fixed inset-0 z-[95] flex-col items-center justify-center bg-bg" data-testid="cold-open">
        <div aria-hidden className="relative flex items-center gap-3 overflow-hidden px-4 py-2.5">
          <svg viewBox="0 0 48 48" className="size-[60px] shrink-0 text-accent">
            <path className="co-p" d="M14 42V10h12.5a9.5 9.5 0 0 1 0 19H14" fill="none" stroke="currentColor" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
            <path className="co-rise" d="M37 3.5l1.7 4.6 4.6 1.7-4.6 1.7L37 16.1l-1.7-4.6-4.6-1.7 4.6-1.7z" fill="currentColor" />
          </svg>
          <span className="co-rise text-[48px] font-[720] leading-none tracking-[-0.045em] text-ink">providia</span>
          <span className="co-sweep pointer-events-none absolute inset-y-0 left-0 w-[70px]" />
        </div>
        <p aria-hidden className="co-rise-2 mt-3.5 text-[16px] text-ink-3">
          Your path to the right opportunity
        </p>
        <button
          type="button"
          onClick={finish}
          className="absolute bottom-[calc(env(safe-area-inset-bottom)+44px)] right-5 inline-flex h-11 items-center rounded-full bg-surface-2 px-4 text-[15px] font-semibold text-ink-2 transition-transform active:scale-[0.97] md:bottom-10 md:right-10"
        >
          Skip<span className="sr-only"> intro</span>
        </button>
      </div>
    </>
  );
}
