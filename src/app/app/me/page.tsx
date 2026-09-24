"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Bell,
  Calculator,
  Cookie,
  FlaskConical,
  Gem,
  Hand,
  LifeBuoy,
  Lock,
  LogOut,
  Moon,
  Pencil,
  ShieldCheck,
  Sparkles,
  Type,
  Wind,
} from "lucide-react";
import { Group } from "@/components/ui/Card";
import { ListRow } from "@/components/ui/ListRow";
import { Segmented } from "@/components/ui/Segmented";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { EditProfileSheet } from "@/components/account/EditProfileSheet";
import { DeletionBanner } from "@/components/account/DeletionBanner";
import { ControlRow, SwitchRow } from "@/components/account/Rows";
import { fmtHHMM, initials } from "@/components/account/format";
import { openCookieSettings } from "@/components/account/cookieSettings";
import { actions, setState, useStore, type State, type ThemePref } from "@/lib/store";
import { stagger, useVariants } from "@/lib/motion";

const selUser = (s: State) => s.user;
const selProfile = (s: State) => s.profile;
const selNotif = (s: State) => s.notifications;
const selSettings = (s: State) => s.settings;
const selPlan = (s: State) => s.plan;

const I = { strokeWidth: 1.8, "aria-hidden": true } as const;

export default function MePage() {
  const router = useRouter();
  const user = useStore(selUser);
  const profile = useStore(selProfile);
  const notif = useStore(selNotif);
  const settings = useStore(selSettings);
  const plan = useStore(selPlan);
  const [edit, setEdit] = useState(false);
  const [signOut, setSignOut] = useState(false);
  const item = useVariants();

  const notifSummary = useMemo(() => {
    const q = notif.quietHours.on ? `Quiet ${fmtHHMM(notif.quietHours.from)}–${fmtHHMM(notif.quietHours.to)}` : "Quiet hours off";
    return `Push ${notif.push ? "on" : "off"} · Email digest ${notif.digest ? "on" : "off"} · ${q}`;
  }, [notif]);

  const study = [profile.course, profile.yearOfStudy].filter(Boolean).join(" · ") || "Add your course and level";
  const planLine =
    plan.tier === "plus" ? `Providia Plus · ${plan.cycle}${plan.cancelAt ? " · ends soon" : ""}` : "Free · See Providia Plus";

  const setSettings = (patch: Partial<State["settings"]>) => setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  return (
    <div className="mx-auto w-full max-w-5xl">
      <h1 className="mb-6 pt-2 text-[34px] font-[720] leading-10 tracking-[-0.03em] text-ink">Me</h1>
      <DeletionBanner />
      <motion.div initial="hidden" animate="show" variants={stagger(0.05)} className="grid items-start gap-[18px] lg:grid-cols-2 lg:gap-6">
        <div className="flex flex-col gap-[18px] lg:gap-6">
          <motion.div variants={item} className="flex items-center gap-3.5 rounded-lg bg-surface p-4 shadow-1">
            <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-accent-soft text-[21px] font-bold text-accent-soft-ink">
              {initials(user?.fullName ?? "")}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold text-ink">{user?.fullName}</p>
              <p className="text-sm leading-5 text-ink-3">{study}</p>
            </div>
            <Button variant="quiet" size="sm" icon={<Pencil />} onClick={() => setEdit(true)} aria-label="Edit profile">
              <span className="max-sm:sr-only">Edit</span>
            </Button>
          </motion.div>

          <motion.div variants={item}>
            <Group>
              <ListRow icon={<Lock {...I} />} title="Privacy & Data" subtitle="Consents, downloads, deletion" href="/app/me/privacy" />
              <ListRow icon={<ShieldCheck {...I} />} title="Security" subtitle="Devices, passkeys, connected accounts" href="/app/me/security" />
              <ListRow icon={<Bell {...I} />} title="Notifications" subtitle={notifSummary} href="/app/me/notifications" />
              <ListRow
                icon={<Cookie {...I} />}
                title="Cookie settings"
                subtitle="This device only · separate from your account consents"
                onClick={() => openCookieSettings(router.push)}
              />
            </Group>
          </motion.div>

          <motion.div variants={item}>
            <Group>
              <ListRow
                icon={<Gem {...I} />}
                iconBg={plan.tier === "plus" ? "bg-gold-soft text-gold" : undefined}
                title="Plan"
                subtitle={planLine}
                href="/app/plan"
              />
              <ListRow icon={<Calculator {...I} />} title="CGPA calculator" subtitle="Units, grades and 4.0 or 5.0 scales" href="/app/tools/cgpa" />
            </Group>
          </motion.div>
        </div>

        <div className="flex flex-col gap-[18px] lg:gap-6">
          <motion.div variants={item}>
            <Group title="Display">
              <ControlRow icon={<Moon {...I} />} title="Dark mode">
                <Segmented<ThemePref>
                  label="Dark mode"
                  value={settings.theme}
                  onChange={(theme) => setSettings({ theme })}
                  options={[
                    { value: "system", label: "Auto" },
                    { value: "light", label: "Light" },
                    { value: "dark", label: "Dark" },
                  ]}
                />
              </ControlRow>
              <ControlRow icon={<Type {...I} />} title="Text size">
                <Segmented<"1" | "1.1" | "1.2">
                  label="Text size"
                  value={String(settings.textScale) as "1" | "1.1" | "1.2"}
                  onChange={(v) => setSettings({ textScale: Number(v) as 1 | 1.1 | 1.2 })}
                  options={[
                    { value: "1", label: "Default" },
                    { value: "1.1", label: "Large" },
                    { value: "1.2", label: "Larger" },
                  ]}
                />
              </ControlRow>
              <SwitchRow
                icon={<Wind {...I} />}
                label="Reduce motion"
                description="Fades instead of slides. Off follows your phone."
                checked={settings.motion === "reduce"}
                onChange={(v) => setSettings({ motion: v ? "reduce" : "system" })}
              />
              <SwitchRow
                icon={<Hand {...I} />}
                label="Haptics"
                description="Gentle vibrations on taps and alerts, where supported."
                checked={settings.haptics}
                onChange={(v) => setSettings({ haptics: v })}
              />
            </Group>
          </motion.div>

          <motion.div variants={item}>
            <Group>
              <ListRow icon={<LifeBuoy {...I} />} title="Help & support" href="/app/help" />
              <ListRow icon={<Sparkles {...I} />} title="What’s new" subtitle="v1.4 · Check this scholarship" href="/app/whats-new" />
              <ListRow icon={<FlaskConical {...I} />} title="Demo tools" subtitle="Reset or switch the sample data" href="/demo" />
            </Group>
          </motion.div>

          <motion.div variants={item}>
            <Group>
              <ListRow icon={<LogOut {...I} />} iconBg="bg-surface-3 text-ink-2" title="Sign out" chevron={false} onClick={() => setSignOut(true)} />
            </Group>
            <p className="mt-3 px-4 text-[13px] leading-5 text-ink-3">Signed in as {user?.email}</p>
          </motion.div>
        </div>
      </motion.div>

      <EditProfileSheet open={edit} onClose={() => setEdit(false)} />
      <Sheet
        open={signOut}
        onClose={() => setSignOut(false)}
        size="sm"
        title="Sign out of Providia?"
        description="Your data stays saved in this browser. You’ll need your password or an email code to get back in."
        footer={
          <div className="flex flex-col gap-2.5">
            <Button
              block
              onClick={() => {
                actions.signOut();
                router.push("/login");
              }}
            >
              Sign out
            </Button>
            <Button block variant="text" onClick={() => setSignOut(false)}>
              Stay signed in
            </Button>
          </div>
        }
      />
    </div>
  );
}
