"use client";
import { sendToInbox } from "@/lib/supabase/client";
import { useId, useState } from "react";
import { Landmark, PhoneCall, ShieldCheck, Camera, Ban } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";

const SCAM_REASONS = ["They asked me to pay", "They asked for bank or card details", "Something else"] as const;
const ERROR_REASONS = ["The deadline is wrong", "A requirement is wrong", "The official link is broken", "Something else"] as const;

export interface ReportContext {
  /** Opportunity id, or "message" for a pasted message from the checker. */
  subject: string;
  excerpt?: string;
}

/**
 * Report sheet (Scam Shield 9.4). The report is saved in the inbox table (sendToInbox) and the database trigger emails it
 * to the owner address (src/app/api/internal/inbox/route.ts). Nothing enforces a review, a reply time or an outcome.
 * "I already paid money" shows what to do next, calmly.
 */
export function ReportSheet({ open, onClose, kind = "scam", context }: { open: boolean; onClose: () => void; kind?: "scam" | "error"; context: ReportContext }) {
  const reasons = kind === "scam" ? SCAM_REASONS : ERROR_REASONS;
  const [reason, setReason] = useState<string>(reasons[0]);
  const [note, setNote] = useState("");
  const [paid, setPaid] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const noteId = useId();
  const paidId = useId();

  const send = async () => {
    setBusy(true);
    const ok = await sendToInbox(kind === "scam" ? "scam-report" : "listing-report", `${reason}${note.trim() ? ` — ${note.trim().slice(0, 500)}` : ""}${paid ? " (already paid)" : ""}`, { reference: context.subject });
    setBusy(false);
    if (!ok) {
      toast("We couldn’t send your report. Check your connection and try again.", { tone: "error" });
      return;
    }
    haptic("success");
    if (paid) setSent(true);
    else {
      toast("Report sent to the Providia team.");
      onClose();
    }
  };

  if (sent) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        title="What to do next"
        description="You’re not to blame. Scammers are practised at this. Acting quickly gives you the best chance of getting money back."
        footer={
          <Button block onClick={onClose}>
            Done
          </Button>
        }
      >
        <ol className="mt-2 flex flex-col gap-2.5">
          <Step icon={<Landmark />} title="Contact your bank quickly">
            Call the number on the back of your card or in your banking app. Ask them to stop or reverse the transfer and to flag the receiving account.
          </Step>
          <Step icon={<Ban />} title="Stop all contact and don’t pay again">
            Scammers often ask for a second “release” or “clearance” fee. Don’t send anything else, even if they threaten you.
          </Step>
          <Step icon={<Camera />} title="Keep the evidence">
            Screenshot the messages, the account number and your payment receipt before anything is deleted.
          </Step>
          <Step icon={<PhoneCall />} title="Report it to the police">
            Your local police or national cybercrime unit can open a case. Bring the screenshots.
          </Step>
          <Step icon={<ShieldCheck />} title="Change passwords you shared">
            If you gave them a password, PIN or code, change it now and turn on two-step sign-in.
          </Step>
        </ol>
        <p className="mt-4 rounded-md bg-accent-soft p-3 text-[14px] leading-5 text-accent-soft-ink">
          <b className="font-semibold">Our rule:</b> Providia never asks for payment or bank details to apply, and we flag anyone who does.
        </p>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={kind === "scam" ? "Thanks for looking out for others" : "Report an error"}
      description={kind === "scam" ? "Tell us what happened. Your report is sent to the Providia team." : "Tell us what looks wrong. Your report is sent to the Providia team."}
      footer={
        <Button block onClick={() => void send()} loading={busy}>
          Send report
        </Button>
      }
    >
      <fieldset className="mt-2 flex flex-col gap-2">
        <legend className="sr-only">What happened?</legend>
        {reasons.map((r) => (
          <label
            key={r}
            className={cn(
              "flex min-h-[56px] cursor-pointer items-center gap-3.5 rounded-[18px] border-[1.5px] bg-surface px-4 py-3 text-[17px] font-semibold text-ink transition-[border-color,box-shadow] active:scale-[0.99]",
              reason === r ? "border-accent shadow-[0_0_0_4px_var(--pv-accent-soft)]" : "border-line",
            )}
          >
            <input
              type="radio"
              name={`report-${kind}`}
              checked={reason === r}
              onChange={() => {
                haptic("select");
                setReason(r);
              }}
              className="size-5 shrink-0 accent-[var(--pv-accent)]"
            />
            {r}
          </label>
        ))}
      </fieldset>

      <div className="mt-4 space-y-2">
        <label htmlFor={noteId} className="block text-sm font-[560] text-ink-2">
          Anything else? (optional)
        </label>
        <input
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder={kind === "scam" ? "e.g. they messaged me on WhatsApp" : "e.g. the official page says 15 October"}
          className="block h-[54px] w-full rounded-md border-[1.5px] border-line bg-surface px-4 text-[17px] text-ink placeholder:text-ink-3 focus:border-accent focus:shadow-[0_0_0_4px_var(--pv-accent-soft)] focus-visible:outline-none"
        />
      </div>

      {kind === "scam" && (
        <div className="mt-4 flex items-start gap-3">
          <input id={paidId} type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="mt-0.5 size-[22px] shrink-0 accent-[var(--pv-accent)]" />
          <label htmlFor={paidId} className="text-[15px] leading-[21px] text-ink">
            I already paid money
            <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-3">We’ll show you what to do next, including contacting your bank quickly.</span>
          </label>
        </div>
      )}
      <p className="mt-4 text-[12px] leading-4 text-ink-3">Don’t include passwords or card numbers.</p>
    </Sheet>
  );
}

function Step({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 rounded-[18px] bg-surface-2 p-3.5">
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface text-ink-2 [&_svg]:size-[18px]">
        {icon}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[15px] font-[650] text-ink">{title}</span>
        <span className="text-[14px] leading-5 text-ink-2">{children}</span>
      </span>
    </li>
  );
}
