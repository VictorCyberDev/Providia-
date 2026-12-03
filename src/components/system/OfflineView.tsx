"use client";
import { useMemo } from "react";
import { WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SystemPage } from "@/components/system/SystemPage";
import { getOpportunity } from "@/data";
import { useOnline } from "@/lib/useOnline";
import { useHydrated, useStore, type State } from "@/lib/store";

const selSaved = (s: State) => s.saved;

/** Anonymous static shell; device state only selects bundled public summaries. */
export function OfflineView() {
  const hydrated = useHydrated();
  const online = useOnline();
  const savedIds = useStore(selSaved);
  const saved = useMemo(
    () => savedIds.flatMap((id) => {
      const opportunity = getOpportunity(id);
      return opportunity && opportunity.trust !== "warning" && opportunity.verification?.officialSource?.status === "confirmed" ? [opportunity] : [];
    }),
    [savedIds],
  );
  const back = hydrated && online;

  return (
    <SystemPage
      tone="warn"
      icon={<WifiOff strokeWidth={1.8} />}
      title={back ? "You’re back online" : "You’re offline"}
      body={back ? "Reload or open your saved opportunities to see current details." : "Reconnect to open full listings, verify deadlines, or sync changes."}
      actions={
        <>
          {back && <Button href="/app/explore?view=saved" block>Open saved opportunities</Button>}
          <Button variant="text" block onClick={() => window.location.reload()}>
            {back ? "Reload" : "Try again"}
          </Button>
        </>
      }
    >
      {hydrated && !back && saved.length > 0 && (
        <section className="overflow-hidden rounded-lg bg-surface shadow-1" aria-labelledby="offline-summaries">
          <h2 id="offline-summaries" className="px-4 pb-1 pt-3 text-sm font-semibold">Saved summaries on this device</h2>
          <p className="px-4 pb-3 text-[13px] text-ink-3">These copies may be out of date.</p>
          <ul className="[&>li+li]:hairline-t">
            {saved.slice(0, 4).map((o) => (
              <li key={o.id} className="px-4 py-3">
                <p className="text-[15px] font-semibold">{o.shortTitle || o.title}</p>
                <p className="mt-1 text-[13px] text-ink-3">{o.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </SystemPage>
  );
}
