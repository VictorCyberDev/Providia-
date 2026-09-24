"use client";
import { useState } from "react";
import Link from "next/link";
import { ClipboardList, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { toast } from "@/components/ui/Toast";
import { formatClock, useCountdown } from "@/components/system/Countdown";

const H72 = 72 * 3600 * 1000;

/**
 * Breach register (note n31): neutral until an incident is logged, drill mode
 * for rehearsals, and the 72-hour regulator clock only starts on logging.
 */
export function BreachRegister() {
  const [drill, setDrill] = useState(true);
  const [incident, setIncident] = useState<{ at: number; drill: boolean } | null>(null);
  const left = useCountdown(incident ? incident.at + H72 : null);

  const loggedAt = incident ? new Date(incident.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {incident ? (
          <Badge tone="info" icon={<ClipboardList aria-hidden />}>
            {incident.drill ? "Drill incident open" : "Incident open (demo)"}
          </Badge>
        ) : (
          <Badge tone="neutral" icon={<ShieldCheck aria-hidden />}>
            No open incidents
          </Badge>
        )}
        {drill && <Badge tone="outline">Drill mode</Badge>}
      </div>

      <div className="rounded-md bg-surface-2 p-4">
        <p className="text-[13px] font-medium text-ink-3">Regulator notice due in</p>
        <p className={`tabular mt-1 text-[32px] font-[740] leading-9 tracking-[-0.02em] ${incident ? "text-ink" : "text-ink-3"}`} aria-live="off">
          {incident ? (left === null ? "72:00:00" : formatClock(left, true)) : "72:00:00"}
          {!incident && <span className="ml-2 align-middle text-[13px] font-semibold tracking-normal">not started</span>}
        </p>
        <p className="mt-1 text-[13px] leading-[18px] text-ink-3" aria-live="polite">
          {incident ? `Clock started ${loggedAt} when the ${incident.drill ? "drill " : ""}incident was logged.` : "72-hour clock starts when an incident is logged"}
        </p>
      </div>

      <Switch
        className="-mx-4"
        checked={drill}
        onChange={setDrill}
        disabled={!!incident}
        label="Drill mode"
        description="Rehearse the process. Nothing is sent to a regulator. (The demo only runs drills.)"
      />

      <div className="flex flex-wrap gap-2">
        {incident ? (
          <Button
            variant="secondary"
            size="md"
            onClick={() => {
              setIncident(null);
              toast(incident.drill ? "Drill closed and added to the register." : "Incident closed (demo).");
            }}
          >
            {incident.drill ? "Close drill" : "Close incident"}
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="md"
            onClick={() => {
              setIncident({ at: Date.now(), drill: true });
              if (!drill) toast("Demo: logged as a drill. Real incidents need staff sign-in.", { tone: "info" });
              else toast("Drill logged. The 72-hour clock has started.", { tone: "info" });
            }}
          >
            Log an incident
          </Button>
        )}
      </div>

      <p className="text-[13px] leading-5 text-ink-3">
        <Link href="/security" className="font-semibold text-accent-soft-ink underline underline-offset-2">
          Notification templates
        </Link>{" "}
        ·{" "}
        <Link href="/privacy" className="font-semibold text-accent-soft-ink underline underline-offset-2">
          Processors & transfers list →
        </Link>
      </p>
    </div>
  );
}
