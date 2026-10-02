"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Download, Receipt, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { SubPage } from "@/components/account/SubPage";
import { cancelDeletion } from "@/components/account/DeletionBanner";
import { supabase } from "@/lib/supabase/client";
import { toast } from "@/components/ui/Toast";
import { fmtDay } from "@/components/account/format";
import { actions, setState, useStore, type State } from "@/lib/store";
import { haptic } from "@/lib/haptics";

const selDeletion = (s: State) => s.deletion;
const selCountry = (s: State) => s.profile.country;
const selExport = (s: State) => s.dataExport;
const GRACE = 30 * 86_400_000;

export default function DeleteAccountPage() {
  const router = useRouter();
  const deletion = useStore(selDeletion);
  const country = useStore(selCountry);
  const exported = useStore(selExport);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const ends = fmtDay(now + GRACE, country);
  const ok = typed.trim() === "DELETE";

  if (deletion) {
    return (
      <SubPage back="/app/me/privacy" backLabel="Privacy & Data" icon={<CalendarClock />} iconTone="danger" title="Deletion scheduled" subtitle={`Your account and data will be deleted on ${fmtDay(deletion.graceEndsAt, country)}. Until then, nothing is lost.`}>
        <div className="space-y-3">
          <Button block variant="secondary" onClick={cancelDeletion}>
            Cancel deletion
          </Button>
          <Button block variant="text" href="/app/me/privacy/download">
            Download my data
          </Button>
        </div>
      </SubPage>
    );
  }

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    haptic("warning");
    const at = Date.now();
    let ends = at + GRACE;
    // Recorded on the server: the account, its data and its documents are deleted when the grace period ends.
    const sb = supabase();
    if (sb) {
      const { data, error } = await sb.rpc("request_account_deletion");
      if (error) {
        setBusy(false);
        toast("We couldn’t schedule the deletion. Check your connection and try again.", { tone: "error" });
        return;
      }
      if (data) ends = Date.parse(data as string);
    }
    setState((s) => ({ ...s, deletion: { requestedAt: at, graceEndsAt: ends } }));
    actions.notify({ kind: "security", title: "Account deletion scheduled", body: `Log in anytime before ${fmtDay(ends, country)} to cancel.`, href: "/app/me/privacy/delete" });
    setTimeout(() => {
      actions.signOut();
      router.push("/login");
    }, 500);
  };

  return (
    <SubPage back="/app/me/privacy" backLabel="Privacy & Data" icon={<Trash2 />} iconTone="danger" title="Delete your account and data?" subtitle="This removes your profile, results, Vault documents, drafts and letters.">
      <form onSubmit={confirm} className="space-y-5">
        <ul className="space-y-3 rounded-[18px] bg-surface p-4 text-sm leading-5 text-ink shadow-1">
          <li className="flex gap-2.5">
            <CalendarClock aria-hidden className="size-[18px] shrink-0 text-ink-3" strokeWidth={1.8} />
            <span>
              <strong className="font-semibold">30-day grace period.</strong> Log in anytime before {ends} to cancel.
            </span>
          </li>
          <li className="flex gap-2.5">
            <Download aria-hidden className="size-[18px] shrink-0 text-ink-3" strokeWidth={1.8} />
            <span>
              {exported ? "You’ve prepared a copy of your data. " : "Download your data first if you want a copy. "}
              <Link href="/app/me/privacy/download" className="font-semibold text-accent-soft-ink underline underline-offset-2">
                {exported ? "Download it again" : "Download my data"}
              </Link>
            </span>
          </li>
          <li className="flex gap-2.5">
            <Receipt aria-hidden className="size-[18px] shrink-0 text-ink-3" strokeWidth={1.8} />
            <span>We keep payment receipts as tax law requires, and nothing else.</span>
          </li>
        </ul>

        <TextField
          label="Type DELETE to confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          hint={typed && !ok ? "Type DELETE in capital letters." : "You’ll be signed out straight away."}
        />

        <div className="flex flex-col gap-2.5 pt-2">
          <Button type="submit" block variant="danger" disabled={!ok} loading={busy}>
            Delete my account
          </Button>
          <Button type="button" block variant="text" onClick={() => router.push("/app/me/privacy")}>
            Keep my account
          </Button>
        </div>
      </form>
    </SubPage>
  );
}
