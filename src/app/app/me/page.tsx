"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Calculator,
  Cookie,
  Gift,
  Gem,
  Hand,
  LifeBuoy,
  Lock,
  LogOut,
  Target,
  Banknote,
  LayoutDashboard,
  MessageCircleQuestion,
  FileUser,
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
import { authHeader } from "@/lib/supabase/client";
import { CurrencySwitch } from "@/components/ui/Money";
import { flag } from "@/lib/flags";
import { ProfileKnowledge } from "@/components/account/ProfileKnowledge";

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
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let off = false;
    void authHeader().then((h) => {
      if (!h.Authorization) return;
      void fetch("/api/admin/me", { headers: h, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((b: { admin?: boolean } | null) => !off && setIsAdmin(!!b?.admin))
        .catch(() => undefined);
    });
    return () => {
      off = true;
    };
  }, []);
  const [signOut, setSignOut] = useState(false);

  const notifSummary = useMemo(() => {
    const q = notif.quietHours.on ? `Quiet ${fmtHHMM(notif.quietHours.from)}–${fmtHHMM(notif.quietHours.to)}` : "Quiet hours off";
    return `Push ${notif.push ? "on" : "off"} · Email digest ${notif.digest ? "on" : "off"} · ${q}`;
  }, [notif]);

  const study = [profile.course, profile.yearOfStudy].filter(Boolean).join(" · ") || "Add your course and level";
  const planLine =
    plan.tier === "plus" ? `Providia Plus · ${plan.cycle}${plan.cancelAt ? " · ends soon" : ""}` : "Free · See Providia Plus";

  const setSettings = (patch: Partial<State["settings"]>) => setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  const enter = (i: number) => ({ className: "pv-enter", style: { "--i": i } as CSSProperties });

  return (
    <div className="mx-auto w-full max-w-[1040px]">
      <header className="mb-8 flex items-center gap-4 pt-2 lg:mb-10">
        <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-accent-soft text-[20px] font-bold text-accent-soft-ink lg:size-16 lg:text-[22px]">
          {initials(user?.fullName ?? "")}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-balance text-[26px] font-[720] leading-[31px] tracking-[-0.03em] text-ink lg:text-[34px] lg:leading-10">{user?.fullName ?? "Profile"}</h1>
          <p className="mt-0.5 text-[15px] leading-5 text-ink-3">{study}</p>
        </div>
        <Button variant="quiet" size="sm" icon={<Pencil />} onClick={() => setEdit(true)} aria-label="Edit profile">
          <span className="max-sm:sr-only">Edit</span>
        </Button>
      </header>
      <DeletionBanner />
      {flag("SMART_HOME_V1", { id: user?.id }) && <ProfileKnowledge />}
      <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-x-10 lg:gap-y-8">
        <div className="flex flex-col gap-8">
          <div {...enter(0)}>
            <Group title="Account">
              <ListRow icon={<Gift {...I} />} iconBg="text-gold" title="Invite friends" subtitle="Get Providia Plus free" href="/app/invite" />
              <ListRow icon={<Lock {...I} />} title="Privacy & Data" subtitle="Consents, downloads, deletion" href="/app/me/privacy" />
              <ListRow icon={<ShieldCheck {...I} />} title="Security" subtitle="Devices, passkeys, connected accounts" href="/app/me/security" />
              <ListRow icon={<Bell {...I} />} title="Notifications" subtitle={notifSummary} href="/app/me/notifications" />
              <ListRow
                icon={<Gem {...I} />}
                iconBg={plan.tier === "plus" ? "text-gold" : undefined}
                title="Plan"
                subtitle={planLine}
                href="/app/plan"
              />
            </Group>
          </div>

          <div {...enter(1)}>
            <Group title="Tools and help">
              <ListRow icon={<Target {...I} />} title="Goals and preferences" subtitle="What you’re looking for and where" href="/app/me/goals" />
              {isAdmin && <ListRow icon={<LayoutDashboard {...I} />} title="Admin dashboard" subtitle="Insights, people, messages and system" href="/admin" />}
              <ListRow icon={<MessageCircleQuestion {...I} />} title="Interview practice" subtitle="Answer out loud, get feedback" href="/app/tools/interview" />
              <ListRow icon={<FileUser {...I} />} title="CV builder" subtitle="One page, AI-polished bullet points" href="/app/tools/cv" />
              <ListRow icon={<Calculator {...I} />} title="Add your result" subtitle="CGPA, GPA, marks or degree class, in your own system" href="/app/tools/cgpa" />
              <ListRow icon={<LifeBuoy {...I} />} title="Help & support" href="/app/help" />
              <ListRow icon={<Sparkles {...I} />} title="How Providia works" subtitle="Six short steps" href="/app/help/how-it-works" />
              <ListRow icon={<Sparkles {...I} />} title="What’s new" subtitle="v1.4 · Check this scholarship" href="/app/whats-new" />
              <ListRow icon={<Cookie {...I} />} title="Cookie settings" subtitle="This device only" onClick={() => openCookieSettings(router.push)} />
            </Group>
          </div>
        </div>

        <div className="flex flex-col gap-8">
          <div {...enter(2)}>
            <Group title="Display">
              <ControlRow icon={<Banknote {...I} />} title="Currency" subtitle="Scholarship amounts are converted at today’s rate">
                <CurrencySwitch />
              </ControlRow>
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
          </div>

          <div {...enter(3)} className="pv-enter flex flex-col items-start gap-1 px-1">
            <Button variant="ghost" size="md" icon={<LogOut />} onClick={() => setSignOut(true)} className="-ml-3 text-ink-2">
              Sign out
            </Button>
            <p className="text-[13px] leading-5 text-ink-3">Signed in as {user?.email}</p>
          </div>
        </div>
      </div>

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
