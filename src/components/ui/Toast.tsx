"use client";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertTriangle, Info, XCircle } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { spring, useCalmMotion } from "@/lib/motion";

type ToastTone = "success" | "error" | "info" | "warning";
interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
  action?: { label: string; onClick: () => void };
}

let items: ToastItem[] = [];
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

export function toast(message: string, opts: { tone?: ToastTone; action?: ToastItem["action"]; duration?: number } = {}) {
  const t: ToastItem = { id: ++seq, tone: opts.tone ?? "success", message, action: opts.action };
  items = [...items.slice(-2), t];
  emit();
  haptic(t.tone === "error" ? "error" : t.tone === "warning" ? "warning" : "success");
  setTimeout(() => dismiss(t.id), opts.duration ?? 3600);
}
function dismiss(id: number) {
  items = items.filter((i) => i.id !== id);
  emit();
}

const icons = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle };
const iconTone = { success: "text-accent", error: "text-danger", info: "text-info", warning: "text-warning" };
const EMPTY: ToastItem[] = [];

export function Toaster() {
  const list = useSyncExternalStore(
    (l) => {
      subs.add(l);
      return () => subs.delete(l);
    },
    () => items,
    () => EMPTY,
  );
  const calm = useCalmMotion();
  return (
    <div
      aria-live="polite"
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--pv-tabbar-h)+env(safe-area-inset-bottom)+12px)] z-[90] flex flex-col items-center gap-2 px-4 lg:bottom-6"
    >
      <AnimatePresence initial={false}>
        {list.map((t) => {
          const Icon = icons[t.tone];
          return (
            <motion.div
              key={t.id}
              layout={!calm}
              initial={calm ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={calm ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
              transition={spring.snappy}
              className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-ink-inverse shadow-3"
            >
              <Icon aria-hidden className={cn("size-5 shrink-0", iconTone[t.tone], "brightness-125")} />
              <p className="min-w-0 flex-1 text-[15px] font-medium leading-5">{t.message}</p>
              {t.action && (
                <button
                  className="-my-2 h-11 shrink-0 rounded-full px-3 text-sm font-semibold text-ink-inverse underline-offset-2 hover:underline"
                  onClick={() => {
                    t.action?.onClick();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
