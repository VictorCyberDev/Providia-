"use client";
import type { ReactNode } from "react";
import { Switch } from "@/components/ui/Switch";

const iconBox = "grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-3 text-ink-2 [&_svg]:size-[18px]";

/** Switch row with a leading icon, aligned with ListRow. */
export function SwitchRow({ icon, ...rest }: { icon: ReactNode; label: string; description?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center pl-4">
      <span className={iconBox}>{icon}</span>
      <Switch {...rest} className="min-w-0 flex-1 pl-3.5" />
    </div>
  );
}

/** Row with a leading icon, title and a trailing control that drops below the title on phones. */
export function ControlRow({ icon, title, subtitle, children }: { icon: ReactNode; title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-x-3.5 gap-y-2.5 px-4 py-2.5">
      <span className={iconBox}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-ink">{title}</span>
        {subtitle && <span className="mt-0.5 block text-[13px] leading-5 text-ink-3">{subtitle}</span>}
      </span>
      <div className="w-full sm:w-auto [&>div]:flex [&>div]:w-full sm:[&>div]:inline-flex sm:[&>div]:w-auto">{children}</div>
    </div>
  );
}
