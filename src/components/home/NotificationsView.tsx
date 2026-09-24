"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BellOff, CheckCheck, Clock, GraduationCap, Settings, ShieldAlert, Sparkles, Info } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { DEMO_NOW } from "@/lib/demoSeed";
import { cn } from "@/lib/cn";
import { setState, useStore, type Notice, type State } from "@/lib/store";
import { LargeTitle } from "./LargeTitle";
import { tzFor } from "./derive";

const selNotices = (s: State) => s.notices;
const selCountry = (s: State) => s.profile.country;

const KIND = {
  deadline: { icon: Clock, tone: "bg-warning-soft text-warning", label: "Deadline" },
  match: { icon: Sparkles, tone: "bg-accent-soft text-accent-soft-ink", label: "New match" },
  nudge: { icon: GraduationCap, tone: "bg-surface-2 text-ink-2", label: "Reminder" },
  security: { icon: ShieldAlert, tone: "bg-info-soft text-info", label: "Security" },
  system: { icon: Info, tone: "bg-surface-2 text-ink-2", label: "Update" },
} as const;

/** Notification centre (Reminders 13.1): grouped by day, newest first. Demo "today" is 24 Sep 2026. */
export function NotificationsView() {
  const router = useRouter();
  const notices = useStore(selNotices);
  const country = useStore(selCountry);
  const tz = tzFor(country) ?? "UTC";
  const dayKey = (ts: number) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(ts);
  // Anchor to the demo clock so the sample data reads "Today" (fall back to real time for newer notices).
  const now = Math.max(DEMO_NOW, ...notices.map((n) => n.at));
  const today = dayKey(now);
  const yesterday = dayKey(now - 86_400_000);
  const time = (ts: number) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(ts);

  const groups = new Map<string, Notice[]>();
  [...notices]
    .sort((a, b) => b.at - a.at)
    .forEach((n) => {
      const k = dayKey(n.at);
      const label = k === today ? "TODAY" : k === yesterday ? "YESTERDAY" : new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "long" }).format(n.at).toUpperCase();
      groups.set(label, [...(groups.get(label) ?? []), n]);
    });
  const unread = notices.filter((n) => !n.read).length;

  const open = (n: Notice) => {
    setState((s) => ({ ...s, notices: s.notices.map((x) => (x.id === n.id ? { ...x, read: true } : x)) }));
    if (n.href) router.push(n.href);
  };
  const markAll = () => setState((s) => ({ ...s, notices: s.notices.map((x) => ({ ...x, read: true })) }));
  const settings = (
    <Link href="/app/me/notifications" aria-label="Notification settings" className="grid size-11 place-items-center rounded-full text-ink hover:bg-surface-2">
      <Settings aria-hidden className="size-[22px]" />
    </Link>
  );

  return (
    <div className="mx-auto max-w-2xl">
      <LargeTitle back="/app" backLabel="Home" title="Notifications" size="page" barActions={settings} actions={<span className="hidden lg:inline-flex">{settings}</span>} />

      {notices.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 pt-10 text-center">
          <span className="grid size-[72px] place-items-center rounded-[24px] bg-surface-2 text-ink-3">
            <BellOff aria-hidden className="size-8" />
          </span>
          <h2 className="text-[20px] font-bold text-ink">You’re all caught up</h2>
          <p className="max-w-sm text-[15px] leading-[21px] text-ink-3">Deadline reminders and new matches show up here. Routines decide when we nudge you.</p>
          <Button variant="soft" href="/app/routines">
            Set up Routines
          </Button>
        </div>
      ) : (
        <>
          {unread > 0 && (
            <div className="mb-2 flex justify-end">
              <button type="button" onClick={markAll} className="inline-flex min-h-11 items-center gap-1.5 px-1 text-[15px] font-semibold text-accent-soft-ink hover:underline">
                <CheckCheck aria-hidden className="size-4" /> Mark all as read
              </button>
            </div>
          )}
          <div className="flex flex-col gap-2.5">
            {[...groups.entries()].map(([label, items]) => (
              <section key={label} aria-label={label.charAt(0) + label.slice(1).toLowerCase()} className="flex flex-col gap-2.5">
                <h2 className="px-1 pt-1 text-[13px] font-[650] text-ink-3">{label}</h2>
                <ul className="flex flex-col gap-2.5">
                  {items.map((n) => {
                    const k = KIND[n.kind];
                    const Icon = k.icon;
                    const isToday = dayKey(n.at) === today;
                    return (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => open(n)}
                          className="flex w-full gap-3 rounded-[20px] bg-surface p-3.5 text-left shadow-1 transition-transform duration-100 active:scale-[0.985]"
                        >
                          <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", k.tone)}>
                            <Icon className="size-5" />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className={cn("text-[15px] text-ink", n.read ? "font-medium" : "font-[650]")}>
                              {!n.read && <span className="sr-only">Unread: </span>}
                              {n.title}
                            </span>
                            <span className="text-[14px] leading-5 text-ink-3">{n.body}</span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-2">
                            <span className="tabular text-[12px] text-ink-3">{isToday ? time(n.at) : label === "YESTERDAY" ? "Yesterday" : ""}</span>
                            {!n.read && <span aria-hidden className="size-2.5 rounded-full bg-accent" />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <p className="mt-5 px-1 text-[13px] leading-[18px] text-ink-3">
            Security codes and critical account alerts always go to your email. We never send SMS or WhatsApp.{" "}
            <Link href="/app/me/notifications" className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
              Notification settings
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
