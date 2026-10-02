"use client";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { setState, useStore, type State } from "@/lib/store";
import { fmtDay } from "./format";
import { supabase } from "@/lib/supabase/client";

const selDeletion = (s: State) => s.deletion;
const selCountry = (s: State) => s.profile.country;

export async function cancelDeletion() {
  const sb = supabase();
  if (sb) {
    const { error } = await sb.rpc("cancel_account_deletion");
    if (error) {
      toast("We couldn’t cancel right now. Check your connection and try again.", { tone: "error" });
      return;
    }
  }
  setState((s) => ({ ...s, deletion: null }));
  toast("Deletion cancelled. Your account stays as it is.");
}

/**
 * "Deletion scheduled — cancel" banner shown after someone who asked to delete
 * their account logs back in during the 30-day grace period (Privacy 11.8).
 * Renders nothing when no deletion is pending. Safe to mount anywhere in /app.
 */
export function DeletionBanner({ className }: { className?: string }) {
  const deletion = useStore(selDeletion);
  const country = useStore(selCountry);
  if (!deletion) return null;
  return (
    <div role="status" className={cn("mb-5 flex flex-wrap items-center gap-3 rounded-lg bg-danger-soft px-4 py-3.5", className)}>
      <CalendarClock aria-hidden className="size-5 shrink-0 text-danger" strokeWidth={1.8} />
      <p className="min-w-0 flex-1 text-[15px] leading-5 text-ink">
        <span className="block font-semibold">Deletion scheduled for {fmtDay(deletion.graceEndsAt, country)}</span>
        <span className="block text-ink-2">Your account and data stay until then.</span>
      </p>
      <Button size="sm" variant="secondary" onClick={cancelDeletion} className="max-sm:w-full">
        Cancel deletion
      </Button>
    </div>
  );
}
