"use client";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Switch } from "@/components/ui/Switch";
import { formatDate } from "@/lib/format";
import type { CookieConsent } from "@/lib/store";
import { CATEGORIES, type Choices } from "./model";

/**
 * Preference Centre body (Cookies board 11.2). Used in the global sheet and on
 * /cookie-settings. Every switch starts from the saved choice, or OFF when there
 * is none — never pre-ticked.
 */
export function PreferenceList({ value, onChange }: { value: Choices; onChange: (v: Choices) => void }) {
  return (
    <div className="overflow-hidden rounded-lg bg-surface shadow-1 [&>*+*]:hairline-t">
      <div className="flex min-h-14 items-start gap-4 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-semibold text-ink">Strictly necessary</p>
          <p className="mt-0.5 text-[13px] leading-[18px] text-ink-3">Keeps you signed in and secure. Can’t be turned off.</p>
        </div>
        <Badge tone="neutral">Always on</Badge>
      </div>
      {CATEGORIES.map((c) => (
        <Switch
          key={c.key}
          label={c.label}
          description={c.description}
          checked={value[c.key]}
          onChange={(on) => onChange({ ...value, [c.key]: on })}
          className="[&_label]:text-[16px] [&_label]:font-semibold"
        />
      ))}
    </div>
  );
}

export function PreferenceIntro({ current }: { current: CookieConsent | null }) {
  return (
    <div className="space-y-2">
      <p className="text-[15px] leading-[21px] text-ink-2">
        Choose what runs on this device. Your choice is saved with the date and policy version.{" "}
        <Link href="/cookies" className="font-medium text-accent-soft-ink underline underline-offset-[3px]">
          Cookie Policy
        </Link>
      </p>
      <p className="text-[13px] leading-[18px] text-ink-3">
        {current
          ? `Saved ${formatDate(new Date(current.decidedAt).toISOString().slice(0, 10)).replace("Sept", "Sep")} · policy ${current.version}${current.region === "tcf" ? " · IAB TCF (demo)" : ""}`
          : "No choice saved yet. Until you choose, only strictly necessary storage is used."}
      </p>
    </div>
  );
}
