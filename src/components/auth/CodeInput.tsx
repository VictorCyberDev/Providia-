"use client";
import { forwardRef, useImperativeHandle, useRef } from "react";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";

export interface CodeInputHandle {
  focus: () => void;
  fill: (code: string) => void;
}

/**
 * Six boxes: autocomplete="one-time-code", numeric keypad, auto-advance,
 * backspace goes back, and a paste of all 6 digits into ANY box fills them all (n11).
 */
export const CodeInput = forwardRef<
  CodeInputHandle,
  { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; invalid?: boolean; disabled?: boolean; describedBy?: string }
>(function CodeInput({ value, onChange, onComplete, invalid, disabled, describedBy }, ref) {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  const set = (next: string) => {
    const v = next.replace(/\D/g, "").slice(0, 6);
    onChange(v);
    if (v.length === 6) onComplete?.(v);
    return v;
  };

  useImperativeHandle(ref, () => ({
    focus: () => inputs.current[Math.min(value.length, 5)]?.focus(),
    fill: (code: string) => {
      const v = set(code);
      inputs.current[Math.min(v.length, 5)]?.focus();
    },
  }));

  const handle = (i: number, raw: string) => {
    let only = raw.replace(/\D/g, "");
    if (!only) return;
    // Typed over an existing digit without selecting it: keep the new one.
    if (only.length === 2 && digits[i]) only = only[0] === digits[i] ? only[1]! : only[0]!;
    if (only.length > 1) {
      // Autofill / paste of the whole code, into any box.
      const v = only.length >= 6 ? set(only.slice(-6)) : set((value.slice(0, i) + only).slice(0, 6));
      inputs.current[Math.min(v.length, 5)]?.focus();
      return;
    }
    haptic("select");
    const arr = digits.slice();
    arr[i] = only;
    const v = set(arr.join(""));
    if (i < 5 && v.length > i) inputs.current[i + 1]?.focus();
  };

  return (
    <div role="group" aria-label="6-digit code" aria-describedby={describedBy} className="grid grid-cols-6 gap-2">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            inputs.current[i] = el;
          }}
          aria-label={`Digit ${i + 1}`}
          name={i === 0 ? "one-time-code" : undefined}
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]*"
          enterKeyHint={i === 5 ? "done" : "next"}
          disabled={disabled}
          value={d}
          aria-invalid={invalid || undefined}
          onFocus={(e) => {
            // Digits fill left to right: tapping an empty box further along jumps to the next free one.
            if (i > value.length) inputs.current[value.length]?.focus();
            else e.currentTarget.select();
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (/\d/.test(text)) {
              e.preventDefault();
              handle(i, text);
            }
          }}
          onChange={(e) => handle(i, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Backspace") {
              e.preventDefault();
              if (d) onChange(value.slice(0, i) + value.slice(i + 1)); else if (i > 0) {
                onChange(value.slice(0, i - 1) + value.slice(i));
                inputs.current[i - 1]?.focus();
              }
            } else if (e.key === "ArrowLeft" && i > 0) inputs.current[i - 1]?.focus();
            else if (e.key === "ArrowRight" && i < 5) inputs.current[i + 1]?.focus();
          }}
          className={cn(
            "tabular h-[62px] w-full min-w-0 rounded-md border-[1.5px] bg-surface p-0 text-center text-[26px] font-[650] text-ink caret-accent transition-[border-color,box-shadow] duration-150 focus-visible:outline-none disabled:opacity-50",
            invalid
              ? "border-danger bg-danger-soft/40 focus:shadow-[0_0_0_4px_var(--pv-danger-soft)]"
              : "border-line focus:border-accent focus:shadow-[0_0_0_4px_var(--pv-accent-soft)]",
          )}
        />
      ))}
    </div>
  );
});
