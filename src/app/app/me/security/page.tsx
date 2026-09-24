"use client";
import { useState } from "react";
import { BellRing, KeyRound, Laptop, Link2, LockKeyhole, Mail, Monitor, ShieldAlert, ShieldCheck, Smartphone, Fingerprint } from "lucide-react";
import { Group } from "@/components/ui/Card";
import { ListRow } from "@/components/ui/ListRow";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Sheet } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { SubPage } from "@/components/account/SubPage";
import { SwitchRow } from "@/components/account/Rows";
import { AddPasswordSheet, ChangeEmailSheet, GoogleSheet } from "@/components/account/SecuritySheets";
import { ago, fmtClock, fmtDay, isSameDay } from "@/components/account/format";
import { setState, uid, useStore, type Device, type State } from "@/lib/store";

const selSecurity = (s: State) => s.security;
const selUser = (s: State) => s.user;
const selCountry = (s: State) => s.profile.country;
const I = { strokeWidth: 1.8, "aria-hidden": true } as const;

function deviceIcon(d: Device) {
  return /windows|mac|pc|linux|laptop/i.test(d.name) ? <Monitor {...I} /> : /ipad|tablet/i.test(d.name) ? <Laptop {...I} /> : <Smartphone {...I} />;
}

const patchSec = (p: Partial<State["security"]>) => setState((s) => ({ ...s, security: { ...s.security, ...p } }));

export default function SecurityPage() {
  const sec = useStore(selSecurity);
  const user = useStore(selUser);
  const country = useStore(selCountry);
  const [now] = useState(() => Date.now());
  const [sheet, setSheet] = useState<null | "email" | "google" | "password" | "everywhere" | "secure">(null);
  const others = sec.devices.filter((d) => !d.current);
  const alerts = sec.alerts.filter((a) => a.kind === "login" && !a.resolved);
  const blocked = sec.alerts.find((a) => a.kind === "blocked");
  const showBlockedExample = !blocked || !blocked.resolved;

  const logOut = (d: Device) => {
    const before = sec.devices;
    patchSec({ devices: before.filter((x) => x.id !== d.id) });
    toast(`Logged out ${d.name}`, { action: { label: "Undo", onClick: () => patchSec({ devices: before }) } });
  };
  const logOutOthers = () => {
    patchSec({ devices: sec.devices.filter((d) => d.current) });
    toast(`Logged out ${others.length} other device${others.length === 1 ? "" : "s"}`);
  };
  const resolve = (id: string) => patchSec({ alerts: sec.alerts.map((a) => (a.id === id ? { ...a, resolved: true } : a)) });
  const dismissBlocked = () =>
    patchSec({
      alerts: blocked
        ? sec.alerts.map((a) => (a.kind === "blocked" ? { ...a, resolved: true } : a))
        : [...sec.alerts, { id: uid("al"), at: Date.now(), kind: "blocked", where: "Email code requests", resolved: true }],
    });

  return (
    <SubPage title="Security" subtitle="Where you’re logged in, how you log in, and what we do when something looks wrong.">
      <div className="flex flex-col gap-6">
        {alerts.map((a) => (
          <section key={a.id} aria-labelledby={`al-${a.id}`} className="rounded-lg bg-surface p-4 shadow-1">
            <div className="flex items-start gap-3">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-info-soft text-info">
                <BellRing className="size-5" strokeWidth={1.8} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id={`al-${a.id}`} className="text-[17px] font-semibold text-ink">
                  New login to your account
                </h2>
                <p className="mt-0.5 text-[15px] text-ink-2">{a.where}</p>
                <p className="text-sm text-ink-3">
                  {isSameDay(a.at, now, country) ? "Today" : fmtDay(a.at, country)} at {fmtClock(a.at, country)}
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Button
                size="md"
                variant="secondary"
                onClick={() => {
                  resolve(a.id);
                  toast("Thanks. We’ll remember this device.");
                }}
              >
                This was me
              </Button>
              <Button size="md" variant="danger" onClick={() => setSheet("secure")}>
                Secure account
              </Button>
            </div>
            <p className="mt-3 text-[13px] leading-5 text-ink-3">We alert you in the app first. We only email you if you don’t open the app within 1 hour.</p>
          </section>
        ))}

        <Group
          title="Active devices"
          footer={others.length > 0 ? undefined : "Only this device is logged in."}
        >
          {sec.devices.map((d) => (
            <div key={d.id} className="flex min-h-16 items-center gap-3.5 px-4 py-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-3 text-ink-2 [&_svg]:size-[18px]">{deviceIcon(d)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-ink">{d.name}</p>
                <p className="text-[13px] leading-5 text-ink-3">
                  {d.current ? "This device · " : ""}
                  {d.where} · {d.current ? "active now" : ago(d.lastActive)}
                </p>
              </div>
              {d.current ? (
                <Badge tone="accent">This device</Badge>
              ) : (
                <Button size="sm" variant="quiet" onClick={() => logOut(d)} aria-label={`Log out ${d.name}`}>
                  Log out
                </Button>
              )}
            </div>
          ))}
          {others.length > 0 && (
            <button type="button" onClick={() => setSheet("everywhere")} className="flex min-h-14 w-full items-center px-4 text-left text-[15px] font-semibold text-danger hover:bg-surface-2">
              Log out everywhere else
            </button>
          )}
        </Group>

        <Group title="Sign-in">
          <SwitchRow
            icon={<Fingerprint {...I} />}
            label="Passkeys & biometrics"
            description={sec.passkey ? "On for this device" : "Log in with your fingerprint or face instead of a password"}
            checked={sec.passkey}
            onChange={(v) => {
              patchSec({ passkey: v });
              toast(v ? "Passkey saved for this device (simulated)" : "Passkey removed from this device");
            }}
          />
          <SwitchRow
            icon={<LockKeyhole {...I} />}
            label="App lock"
            description="Ask for fingerprint after 5 min away"
            checked={sec.appLock}
            onChange={(v) => patchSec({ appLock: v })}
          />
          <ListRow icon={<Mail {...I} />} title="Change email" subtitle={user?.email} onClick={() => setSheet("email")} />
          <ListRow
            icon={<KeyRound {...I} />}
            title={user?.passwordHash ? "Change password" : "Add a password"}
            subtitle={user?.passwordHash ? "Your everyday way to log in" : "You don’t have one yet"}
            onClick={() => setSheet("password")}
          />
        </Group>

        <Group title="Connected accounts">
          <ListRow
            icon={<Link2 {...I} />}
            title={user?.googleLinked ? "Google · linked" : "Google · not linked"}
            subtitle={user?.googleLinked ? `${user.email} · linked ${fmtDay(user.createdAt, country)}` : "Log in with one tap"}
            onClick={() => setSheet("google")}
          />
        </Group>

        {showBlockedExample && (
          <section aria-labelledby="blocked" className="rounded-lg bg-surface p-4 shadow-1">
            <div className="flex items-start gap-3">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-accent-soft text-accent-soft-ink">
                <ShieldCheck className="size-5" strokeWidth={1.8} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="blocked" className="text-[17px] font-semibold text-ink">
                    We blocked a suspicious attempt
                  </h2>
                  {!blocked && <Badge tone="outline">Example</Badge>}
                </div>
                <p className="mt-1 text-[15px] leading-[22px] text-ink-2">Someone tried to request codes for your email 12 times in a few minutes. Your account is safe.</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Button size="md" variant="secondary" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
                Review security
              </Button>
              <Button size="md" variant="quiet" onClick={dismissBlocked}>
                Dismiss
              </Button>
            </div>
          </section>
        )}

        <p className="flex items-start gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3 text-sm leading-5 text-accent-soft-ink">
          <ShieldAlert aria-hidden className="mt-px size-[18px] shrink-0" strokeWidth={1.8} />
          Never share your code. Providia staff will never ask for it, by phone, chat or email.
        </p>
      </div>

      <ChangeEmailSheet open={sheet === "email"} onClose={() => setSheet(null)} />
      <GoogleSheet open={sheet === "google"} onClose={() => setSheet(null)} />
      <AddPasswordSheet open={sheet === "password"} onClose={() => setSheet(null)} hasPassword={Boolean(user?.passwordHash)} />
      <Sheet
        open={sheet === "everywhere" || sheet === "secure"}
        onClose={() => setSheet(null)}
        size="sm"
        title={sheet === "secure" ? "Secure your account" : "Log out everywhere else?"}
        description={
          sheet === "secure"
            ? "We’ll log out every other device, including the new login. Then set a new password so whoever it was can’t get back in."
            : `This logs out ${others.length} other device${others.length === 1 ? "" : "s"}. You stay logged in here.`
        }
        footer={
          <div className="flex flex-col gap-2.5">
            <Button
              block
              onClick={() => {
                logOutOthers();
                if (sheet === "secure") {
                  alerts.forEach((a) => resolve(a.id));
                  setSheet("password");
                } else setSheet(null);
              }}
            >
              {sheet === "secure" ? "Log out others and change password" : "Log out everywhere else"}
            </Button>
            <Button block variant="text" onClick={() => setSheet(null)}>
              Cancel
            </Button>
          </div>
        }
      />
    </SubPage>
  );
}
