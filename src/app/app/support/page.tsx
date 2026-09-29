"use client";
import { useState } from "react";
import { BookOpen, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { Group } from "@/components/ui/Card";
import { ListRow } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { TextArea, TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { SubPage } from "@/components/account/SubPage";
import { COMPANY } from "@/lib/company";
import { sendToInbox } from "@/lib/supabase/client";
import { useStore, type State } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";

const I = { strokeWidth: 1.8, "aria-hidden": true } as const;
const selEmail = (s: State) => s.user?.email ?? "";

export default function SupportPage() {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const account = useStore(selEmail);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const supportEmail = COMPANY.email("support");

  const send = async () => {
    if (msg.trim().length < 5) return;
    setBusy(true);
    const ok = await sendToInbox("support", msg.trim(), { email: (email || account).trim() || undefined });
    setBusy(false);
    if (ok) {
      toast("Message sent. We’ll reply by email.");
      setMsg("");
      setOpen(false);
    } else toast(online ? "We couldn’t send that. Try again in a moment." : "You’re offline. Try again when you’re back online.", { tone: "error" });
  };

  return (
    <SubPage back="/app/help" backLabel="Help" title="Support">
      <div className="flex flex-col gap-6">
        <Group>
          <ListRow icon={<MessageCircle {...I} />} iconBg="text-accent-soft-ink" title="Message us" subtitle="We reply by email, usually within a working day" onClick={() => setOpen(true)} />
          {supportEmail && <ListRow icon={<Mail {...I} />} title="Email support" subtitle={supportEmail} href={`mailto:${supportEmail}`} />}
          <ListRow icon={<BookOpen {...I} />} title="Help centre" subtitle="Answers to the most common questions" href="/app/help" />
        </Group>

        <p className="flex items-start gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3 text-sm leading-5 text-accent-soft-ink">
          <ShieldCheck aria-hidden className="mt-px size-[18px] shrink-0" strokeWidth={1.8} />
          Support will never ask for your password, code or payment details.
        </p>
      </div>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Message us"
        description="Tell us what’s happening. Don’t include passwords, codes or card numbers."
        footer={
          <Button block loading={busy} disabled={msg.trim().length < 5} onClick={() => void send()}>
            Send message
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <TextArea label="Your message" value={msg} onChange={(e) => setMsg(e.target.value)} className="min-h-32" />
          {!account && <TextField label="Your email (so we can reply)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />}
        </div>
      </Sheet>
    </SubPage>
  );
}
