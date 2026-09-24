"use client";
import Link from "next/link";
import { Bell, Calculator, Download, Gauge, Moon, ShieldCheck, Smartphone, Sun, SunMoon, Vibrate, Wind, Lock } from "lucide-react";
import type { ReactNode } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { setState, useStore, type State, type ThemePref } from "@/lib/store";
import { useInstallPrompt } from "@/lib/useInstallPrompt";

const selSettings = (s: State) => s.settings;
const selNotif = (s: State) => s.notifications;

const nextTheme: Record<ThemePref, ThemePref> = { system: "light", light: "dark", dark: "system" };
const themeLabel: Record<ThemePref, string> = { system: "Auto", light: "Light", dark: "Dark" };

/** Samsung One UI–style quick settings: big toggle tiles, one tap each. */
export function QuickPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useStore(selSettings);
  const notif = useStore(selNotif);
  const install = useInstallPrompt();
  const setSettings = (patch: Partial<State["settings"]>) => setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  const ThemeIcon = settings.theme === "dark" ? Moon : settings.theme === "light" ? Sun : SunMoon;

  return (
    <Sheet open={open} onClose={onClose} title="Quick panel" description="Changes apply instantly and stay on this device.">
      <div className="grid grid-cols-2 gap-2.5 pt-2">
        <Tile on={settings.theme !== "system"} icon={<ThemeIcon />} label="Theme" state={themeLabel[settings.theme]} onClick={() => setSettings({ theme: nextTheme[settings.theme] })} />
        <Tile on={settings.motion === "reduce"} icon={<Wind />} label="Reduce motion" state={settings.motion === "reduce" ? "On" : "Off"} onClick={() => setSettings({ motion: settings.motion === "reduce" ? "system" : "reduce" })} />
        <Tile on={settings.haptics} icon={<Vibrate />} label="Haptics" state={settings.haptics ? "On" : "Off"} onClick={() => setSettings({ haptics: !settings.haptics })} />
        <Tile on={settings.dataSaver} icon={<Gauge />} label="Data saver" state={settings.dataSaver ? "On" : "Off"} onClick={() => setSettings({ dataSaver: !settings.dataSaver })} />
        <Tile
          on={notif.quietHours.on}
          icon={<Bell />}
          label="Quiet hours"
          state={notif.quietHours.on ? `${notif.quietHours.from}–${notif.quietHours.to}` : "Off"}
          onClick={() => setState((s) => ({ ...s, notifications: { ...s.notifications, quietHours: { ...s.notifications.quietHours, on: !s.notifications.quietHours.on } } }))}
        />
        <Tile
          on={false}
          icon={install.installed ? <Smartphone /> : <Download />}
          label={install.installed ? "App installed" : "Install app"}
          state={install.installed ? "Ready" : install.canPrompt ? "Tap to install" : "How to"}
          onClick={() => void install.prompt()}
        />
      </div>

      <div className="mt-5">
        <p id="ts-label" className="mb-2 text-sm font-medium text-ink-2">
          Text size
        </p>
        <div role="radiogroup" aria-labelledby="ts-label" className="grid grid-cols-3 gap-2">
          {([1, 1.1, 1.2] as const).map((v) => (
            <button
              key={v}
              role="radio"
              aria-checked={settings.textScale === v}
              onClick={() => {
                haptic("select");
                setSettings({ textScale: v });
              }}
              className={cn(
                "h-12 rounded-md font-semibold transition-colors",
                settings.textScale === v ? "bg-ink text-ink-inverse" : "bg-surface-3 text-ink-2",
              )}
              style={{ fontSize: `${14 * v}px` }}
            >
              {v === 1 ? "Default" : v === 1.1 ? "Large" : "Larger"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        <Shortcut href="/check" icon={<ShieldCheck />} label="Scam check" onClick={onClose} />
        <Shortcut href="/tools/cgpa" icon={<Calculator />} label="CGPA" onClick={onClose} />
        <Shortcut href="/me/privacy" icon={<Lock />} label="Privacy" onClick={onClose} />
      </div>
      {install.hint && <p className="mt-4 rounded-md bg-surface-3 p-3 text-[13px] leading-5 text-ink-2">{install.hint}</p>}
    </Sheet>
  );
}

function Tile({ on, icon, label, state, onClick }: { on: boolean; icon: ReactNode; label: string; state: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        haptic("select");
        onClick();
      }}
      className={cn(
        "flex min-h-[76px] items-center gap-3 rounded-[22px] px-4 text-left transition-[background-color,transform] duration-150 active:scale-[0.97]",
        on ? "bg-accent text-accent-ink" : "bg-surface-3 text-ink",
      )}
    >
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-5", on ? "bg-white/20" : "bg-surface")}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold leading-5">{label}</span>
        <span className={cn("block text-[12px] leading-4", on ? "opacity-85" : "text-ink-3")}>{state}</span>
      </span>
    </button>
  );
}

function Shortcut({ href, icon, label, onClick }: { href: string; icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <Link href={href} onClick={onClick} className="flex h-20 flex-col items-center justify-center gap-1.5 rounded-lg bg-surface-3 text-[13px] font-semibold text-ink-2 hover:text-ink [&_svg]:size-5">
      {icon}
      {label}
    </Link>
  );
}
