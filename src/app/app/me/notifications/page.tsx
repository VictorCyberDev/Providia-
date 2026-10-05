"use client";
import { useState, useSyncExternalStore } from "react";
import { BellRing, CalendarClock, Inbox, Mail, Moon, Smartphone, Workflow } from "lucide-react";
import { Group } from "@/components/ui/Card";
import { ListRow } from "@/components/ui/ListRow";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { SubPage, Note } from "@/components/account/SubPage";
import { SwitchRow } from "@/components/account/Rows";
import { applyConsent } from "@/components/account/ConsentList";
import { fmtHHMM } from "@/components/account/format";
import { setState, useStore, type State } from "@/lib/store";

const selNotif = (s: State) => s.notifications;
const selReminders = (s: State) => s.consents.reminders.on;
const I = { strokeWidth: 1.8, "aria-hidden": true } as const;
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

type Perm = NotificationPermission | "unsupported";
const noop = () => () => {};
const readPerm = (): Perm => (typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported");

const patch = (p: Partial<State["notifications"]>) => setState((s) => ({ ...s, notifications: { ...s.notifications, ...p } }));

export default function NotificationSettingsPage() {
  const n = useStore(selNotif);
  const reminders = useStore(selReminders);
  const initialPerm = useSyncExternalStore(noop, readPerm, () => "default" as Perm);
  const [permOverride, setPermOverride] = useState<Perm | null>(null);
  const perm = permOverride ?? initialPerm;

  const setPush = async (on: boolean) => {
    if (!on) {
      patch({ push: false });
      return;
    }
    // Phase 1: we only ASK for permission. Nothing is ever sent through the Push API.
    if (perm === "unsupported") {
      toast("This browser can’t show notifications. You’ll still see everything in the app.", { tone: "info" });
      return;
    }
    let p: Perm = perm;
    if (p === "default") {
      try {
        p = await Notification.requestPermission();
      } catch {
        p = "denied";
      }
      setPermOverride(p);
    }
    if (p === "granted") {
      patch({ push: true });
      toast("Push is on for this device");
    } else {
      toast("Notifications are blocked in your browser settings. You can allow them there, then try again.", { tone: "info", duration: 5000 });
    }
  };

  const testNote = () =>
    toast("Test: a scholarship you saved closes in 6 days. You’re 80% ready.", { tone: "info", duration: 5000 });

  return (
    <SubPage title="Notification settings" subtitle="Three channels and quiet hours. Choose what you’re reminded about in Routines.">
      <div className="flex flex-col gap-6">
        <Group title="Channels">
          <ListRow icon={<Inbox {...I} />} title="In-app" subtitle="Everything lands in your notification centre" value="Always on" />
          <SwitchRow
            icon={<Smartphone {...I} />}
            label="Push on this device"
            description={
              perm === "denied" && !n.push
                ? "Blocked in your browser settings"
                : perm === "unsupported"
                  ? "Not supported in this browser"
                  : "Deadlines, new matches"
            }
            checked={n.push}
            onChange={setPush}
          />
          <SwitchRow
            icon={<CalendarClock {...I} />}
            label="Deadline reminder emails"
            description="7 and 2 days before deadlines you saved (Plus: also 14 days and 1 day)"
            checked={reminders}
            onChange={(v) => {
              applyConsent("reminders", v, "notification-settings");
              toast(v ? "Deadline emails on" : "Deadline emails off");
            }}
          />
          <SwitchRow
            icon={<Mail {...I} />}
            label="Weekly email digest"
            description="New scholarships that fit you · max 1 per week"
            checked={n.digest}
            onChange={(v) => {
              applyConsent("digest", v, "notification-settings");
              toast(v ? "Digest on. At most one email a week." : "Digest off");
            }}
          />
        </Group>

        {n.push && (
          <Note icon={<BellRing />}>
            <p>
              Alerts appear inside the app. Lock-screen notifications are coming soon.
            </p>
            <Button size="sm" variant="secondary" className="mt-2.5" onClick={testNote}>
              Test notification
            </Button>
          </Note>
        )}

        <Group title="When">
          <SwitchRow
            icon={<Moon {...I} />}
            label="Quiet hours"
            description={n.quietHours.on ? `${fmtHHMM(n.quietHours.from, true)} – ${fmtHHMM(n.quietHours.to, true)}` : "Off. We may nudge you at any time."}
            checked={n.quietHours.on}
            onChange={(on) => patch({ quietHours: { ...n.quietHours, on } })}
          />
          {n.quietHours.on && (
            <div className="grid grid-cols-2 gap-3 px-4 pb-4 pt-2">
              <SelectField label="From" value={n.quietHours.from} onChange={(e) => patch({ quietHours: { ...n.quietHours, from: e.target.value } })}>
                {TIMES.map((t) => (
                  <option key={t} value={t}>
                    {fmtHHMM(t, true)}
                  </option>
                ))}
              </SelectField>
              <SelectField label="To" value={n.quietHours.to} onChange={(e) => patch({ quietHours: { ...n.quietHours, to: e.target.value } })}>
                {TIMES.map((t) => (
                  <option key={t} value={t}>
                    {fmtHHMM(t, true)}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
        </Group>

        <Group>
          <ListRow icon={<Workflow {...I} />} title="Routines" subtitle="Pick which deadlines and matches remind you, and when" href="/app/routines" />
        </Group>

        <p className="px-1 text-[13px] leading-5 text-ink-3">Security codes and critical account alerts always go to your email. We never send SMS or WhatsApp.</p>
      </div>
    </SubPage>
  );
}
