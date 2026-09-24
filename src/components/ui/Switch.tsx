"use client";
import { useId } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { spring } from "@/lib/motion";

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
  hideLabel,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className={cn("flex min-h-14 items-center gap-4 px-4 py-3", className)}>
      <div className={cn("min-w-0 flex-1", hideLabel && "sr-only")}>
        <label htmlFor={id} className="block text-[15px] font-medium text-ink">
          {label}
        </label>
        {description && <p id={`${id}-d`} className="mt-0.5 text-[13px] leading-5 text-ink-3">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-d` : undefined}
        disabled={disabled}
        onClick={() => {
          haptic("select");
          onChange(!checked);
        }}
        className={cn(
          "relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200 disabled:opacity-50",
          "before:absolute before:-inset-[7px] before:content-['']",
          checked ? "bg-accent" : "bg-line-strong",
        )}
      >
        <motion.span
          layout
          transition={spring.snappy}
          className={cn("block size-[27px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.2)]", checked && "ml-auto")}
        />
      </button>
    </div>
  );
}
