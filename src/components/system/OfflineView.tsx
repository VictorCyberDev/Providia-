"use client";
import { useMemo } from "react";
import Link from "next/link";
import { ChevronRight, FileText, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SampleTag } from "@/components/ui/Badge";
import { DeadlineChip } from "@/components/opportunity/DeadlineChip";
import { SystemPage } from "@/components/system/SystemPage";
import { getOpportunity } from "@/data";
import { useOnline } from "@/lib/useOnline";
import { useHydrated, useStore, type State } from "@/lib/store";

const selSaved = (s: State) => s.saved;
const selApps = (s: State) => s.applications;

/**
 * 17.6 — offline fallback (PWA). Rendered statically and precached by public/sw.js,
 * then filled from this device's local store: saved scholarships and drafts stay readable.
 */
export function OfflineView() {
  const hydrated = useHydrated();
  const online = useOnline();
  const savedIds = useStore(selSaved);
  const apps = useStore(selApps);

  const saved = useMemo(() => savedIds.map((id) => getOpportunity(id)).filter((o): o is NonNullable<typeof o> => !!o), [savedIds]);
  const drafts = useMemo(() => apps.filter((a) => a.statement?.text), [apps]);

  const back = hydrated && online;
  const n = hydrated ? saved.length : null;
  const body =
    n === null
      ? "Your saved scholarships and drafts are still here. We’ll sync when you’re back."
      : n === 0
        ? "Your drafts are still here. We’ll sync when you’re back."
        : `Your ${n} saved scholarship${n === 1 ? "" : "s"} and drafts are still here. We’ll sync when you’re back.`;

  return (
    <SystemPage
      tone="warn"
      icon={<WifiOff strokeWidth={1.8} />}
      title={back ? "You’re back online" : "You’re offline"}
      body={back ? "Your saved scholarships and drafts are safe on this device. Reload to sync the latest." : body}
      actions={
        <>
          <Button href={n ? "/app/explore?view=saved" : "/app"} block>
            {n ? "Open saved scholarships" : "Open Providia"}
          </Button>
          <Button variant="text" block onClick={() => window.location.reload()}>
            {back ? "Reload" : "Try again"}
          </Button>
        </>
      }
    >
      {hydrated && (saved.length > 0 || drafts.length > 0) && (
        <div className="overflow-hidden rounded-lg bg-surface shadow-1" aria-label="Available offline">
          <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase leading-[14px] tracking-[0.06em] text-ink-3">Available offline</p>
          <ul className="[&>li+li]:hairline-t">
            {saved.slice(0, 4).map((o) => (
              <li key={o.id}>
                <Link href={`/app/s/${o.slug}`} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{o.shortTitle || o.title}</span>
                    <span className="mt-1 flex items-center gap-2">
                      <DeadlineChip deadline={o.deadline} />
                      <SampleTag />
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" strokeWidth={1.8} />
                </Link>
              </li>
            ))}
            {drafts.slice(0, 2).map((a) => {
              const o = getOpportunity(a.oppId);
              return (
                <li key={a.id}>
                  <Link href={`/app/applications/${a.id}/statement`} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                    <FileText aria-hidden className="size-5 shrink-0 text-ink-3" strokeWidth={1.8} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">Statement draft</span>
                      <span className="block truncate text-[13px] text-ink-3">{o?.shortTitle ?? "Saved draft"}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" strokeWidth={1.8} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </SystemPage>
  );
}
