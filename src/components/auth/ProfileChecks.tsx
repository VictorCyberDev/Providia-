"use client";
import Link from "next/link";
import { useId, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { haptic } from "@/lib/haptics";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/cn";
import { useCalmMotion } from "@/lib/motion";
import type { Level } from "@/lib/store";
import { CheckRow } from "./AuthPage";
import type { OptionalChoices } from "./signupDraft";

export const LEVELS: Array<{ value: Level; label: string }> = [
  { value: "secondary", label: "Secondary" },
  { value: "undergraduate", label: "Undergraduate" },
  { value: "postgraduate", label: "Postgraduate" },
];

export function LevelPicker({ value, onChange }: { value: Level | ""; onChange: (v: Level) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-sm font-[560] text-ink-2">
        Education level
      </span>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-3 gap-1 rounded-[14px] bg-surface-3 p-1">
        {LEVELS.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                haptic("select");
                onChange(o.value);
              }}
              className={cn(
                "h-11 min-w-0 rounded-[11px] px-1 text-[14px] font-semibold transition-[background-color,color,box-shadow] duration-150",
                on ? "bg-surface text-ink shadow-1" : "text-ink-3 hover:text-ink-2",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const OPTIONAL: Array<{ key: keyof OptionalChoices; label: string; desc: string }> = [
  { key: "personalise", label: "Learn from what I save and open", desc: "Optional. Providia always uses your education profile to find and rank opportunities that fit you; this only lets it also learn from your activity." },
  { key: "aiProfile", label: "Let AI read my profile to draft applications", desc: "Only when you start a draft, and only the fields you pick." },
  { key: "anonImprove", label: "Help improve Providia with anonymised data", desc: "No names, no documents." },
  { key: "reminders", label: "Deadline reminders", desc: "Email 7 and 2 days before deadlines you save. The weekly digest is separate." },
];

/** Terms (required), then the optional choices — collapsed, never blocking the button (n9). Only deadline reminders start on (a service for scholarships you save). Everyone gets the same account, whatever their age. */
export function RequiredChecks({
  isAdult,
  onAdult,
  terms,
  onTerms,
  termsError,
}: {
  isAdult: boolean;
  onAdult: (v: boolean) => void;
  terms: boolean;
  onTerms: (v: boolean) => void;
  termsError?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-4">
      <CheckRow
        id={`${id}-terms`}
        checked={terms}
        onChange={onTerms}
        invalid={termsError}
        hint="Required. We use your IP address once to detect your country, then discard it."
      >
        I agree to the{" "}
        <Link href="/terms" target="_blank" className="font-semibold text-accent-soft-ink underline underline-offset-2">
          Terms
        </Link>{" "}
        and{" "}
        <Link href="/privacy" target="_blank" className="font-semibold text-accent-soft-ink underline underline-offset-2">
          Privacy Policy
        </Link>
      </CheckRow>
      {termsError && (
        <p role="alert" className="rounded-sm bg-danger-soft px-3 py-2.5 text-[13px] leading-[18px] text-danger">
          Please agree to the Terms and Privacy Policy to continue. Your other choices are optional.
        </p>
      )}
    </div>
  );
}

export function OptionalChoicesBox({ value, onChange, isAdult }: { value: OptionalChoices; onChange: (v: OptionalChoices) => void; isAdult: boolean }) {
  const [open, setOpen] = useState(false);
  const calm = useCalmMotion();
  const id = useId();
  const count = Object.values(value).filter(Boolean).length;
  return (
    <div className="rounded-[18px] bg-surface px-1 shadow-[inset_0_0_0_1px_var(--pv-line)]">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 w-full items-center gap-3 rounded-[16px] px-3 text-left"
        data-testid="optional-choices"
      >
        <span className="flex-1">
          <span className="block text-[15px] font-[650] text-ink">Optional choices</span>
          <span className="block text-[13px] text-ink-3">{count ? `${count} on · ` : "All off · "}Change anytime in Me › Privacy</span>
        </span>
        <ChevronDown aria-hidden className={cn("size-5 text-ink-3 transition-transform duration-200", open && "rotate-180")} strokeWidth={1.8} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            initial={calm ? { opacity: 0 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: calm ? 0.1 : 0.22 }}
            className="[&>*]:hairline-t"
          >
            {OPTIONAL.map((o) => {
              const locked = false;
              return (
                <Switch
                  key={o.key}
                  className="px-3"
                  label={o.label}
                  description={locked ? "Unlocks after a parent or guardian approves your account." : o.desc}
                  checked={locked ? false : value[o.key]}
                  disabled={locked}
                  onChange={(v) => onChange({ ...value, [o.key]: v })}
                />
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
