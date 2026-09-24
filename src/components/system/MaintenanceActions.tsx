"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { DEMO_MODE } from "@/lib/config";
import { setState, useHydrated, useStore, type State } from "@/lib/store";

const selMaint = (s: State) => s.admin.maintenance;

/** 17.7 — "Notify me when it's back" is in-app/push only (never another email). */
export function MaintenanceActions() {
  const router = useRouter();
  const hydrated = useHydrated();
  const maintenance = useStore(selMaint);
  const [notify, setNotify] = useState(false);

  return (
    <>
      <p aria-live="polite" className="min-h-[18px] text-center text-[13px] leading-[18px] text-ink-3">
        {notify ? "Notification on. We’ll tell you here, or by push if you allow it. No email." : "We’ll tell you here, or by push. Never another email."}
      </p>
      <Button
        block
        variant={notify ? "soft" : "primary"}
        icon={notify ? <Check strokeWidth={1.8} aria-hidden /> : <BellRing strokeWidth={1.8} aria-hidden />}
        aria-pressed={notify}
        onClick={() => {
          setNotify((v) => !v);
          if (!notify) toast("We’ll let you know the moment Providia is back.", { tone: "info" });
        }}
      >
        {notify ? "We’ll notify you" : "Notify me when it’s back"}
      </Button>
      {DEMO_MODE && (
        <Button
          variant="text"
          block
          onClick={() => {
            setState((s) => ({ ...s, admin: { ...s.admin, maintenance: false } }));
            toast("Maintenance mode is off (demo).");
            router.replace("/app");
          }}
        >
          {hydrated && maintenance ? "Exit maintenance (demo)" : "Back to the app (demo)"}
        </Button>
      )}
    </>
  );
}
