"use client";
import { Check } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";

export interface GradeOption {
  value: string;
  sub?: string;
}

/** Grades are picked, never typed (n16): big tap targets in a sheet. */
export function GradePickerSheet({
  open,
  onClose,
  title,
  description,
  options,
  value,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  options: GradeOption[];
  value: string | null;
  onPick: (v: string) => void;
}) {
  const cols = options.length > 6 ? "grid-cols-3" : options.length > 4 ? "grid-cols-3" : "grid-cols-2";
  return (
    <Sheet open={open} onClose={onClose} title={title} description={description} size="sm">
      <div role="radiogroup" aria-label={title} className={cn("grid gap-2.5 pt-2", cols)}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                haptic("select");
                onPick(o.value);
                onClose();
              }}
              className={cn(
                "relative flex h-[72px] flex-col items-center justify-center rounded-md text-center transition-[background-color,transform] duration-100 active:scale-[0.97]",
                on ? "bg-accent text-accent-ink shadow-accent" : "bg-surface-2 text-ink hover:bg-surface-3",
              )}
            >
              <span className="text-[22px] font-[720] leading-none">{o.value}</span>
              {o.sub && <span className={cn("mt-1.5 text-[12px] font-medium", on ? "text-accent-ink/80" : "text-ink-3")}>{o.sub}</span>}
              {on && <Check aria-hidden className="absolute right-2 top-2 size-4" strokeWidth={2.4} />}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
