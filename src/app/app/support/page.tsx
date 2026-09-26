"use client";
import { COMPANY } from "@/lib/company";
import { useState } from "react";
import { BookOpen, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { Group } from "@/components/ui/Card";
import { ListRow } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { SubPage } from "@/components/account/SubPage";
import { useOnline } from "@/lib/useOnline";

const I = { strokeWidth: 1.8, "aria-hidden": true } as const;
const SUPPORT_EMAIL = COMPANY.email("support") || "Send us a message in the app";

export default function SupportPage() {
  const [chat, setChat] = useState(false);
  const online = useOnline();
  return (
    <SubPage back="/app/help" backLabel="Help" title="Support">
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-3 rounded-lg bg-surface p-4 shadow-1">
          <span className="relative flex size-3 shrink-0" aria-hidden>
            <span className={online ? "absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-40 motion-reduce:hidden" : "hidden"} />
            <span className={online ? "relative inline-flex size-3 rounded-full bg-accent" : "relative inline-flex size-3 rounded-full bg-warning"} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-semibold text-ink">{online ? "All systems normal" : "You’re offline"}</p>
            <p className="text-[13px] leading-5 text-ink-3">{online ? "Status · demo. Live status arrives with the real service." : "Messages will send when you’re back online."}</p>
          </div>
        </div>

        <Group>
          <ListRow icon={<MessageCircle {...I} />} iconBg="text-accent-soft-ink" title="Chat with us" subtitle="Replies in about 4 hours · Mon–Sat" onClick={() => setChat(true)} />
          <ListRow icon={<Mail {...I} />} title="Email support" subtitle={SUPPORT_EMAIL} onClick={() => setChat(true)} />
          <ListRow icon={<BookOpen {...I} />} title="Help centre" subtitle="Answers to the most common questions" href="/app/help" />
        </Group>

        <p className="flex items-start gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3 text-sm leading-5 text-accent-soft-ink">
          <ShieldCheck aria-hidden className="mt-px size-[18px] shrink-0" strokeWidth={1.8} />
          Support will never ask for your password, code or payment details.
        </p>
      </div>

      <Sheet
        open={chat}
        onClose={() => setChat(false)}
        size="sm"
        title="Live support arrives later"
        description="This is a demo, so nobody is on the other end yet."
        footer={
          <div className="flex flex-col gap-2.5">
            <Button block href="/app/help">
              Browse help articles
            </Button>
            <Button block variant="text" onClick={() => setChat(false)}>
              Close
            </Button>
          </div>
        }
      >
        <p className="text-[15px] leading-6 text-ink-2">
          Chat replies come in about 4 hours, Monday to Saturday{COMPANY.email("support") ? `, and you can also email ${COMPANY.email("support")}` : ""}. The help centre covers codes, scam checks, AI drafting and deleting your data.
        </p>
      </Sheet>
    </SubPage>
  );
}
