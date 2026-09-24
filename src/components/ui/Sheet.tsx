"use client";
import { AnimatePresence, motion, useDragControls, type PanInfo } from "framer-motion";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useHydrated } from "@/lib/store";
import { useMedia } from "@/lib/useMedia";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { ease, useCalmMotion } from "@/lib/motion";
import { IconButton } from "./Button";

const FOCUSABLE = 'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])';

/**
 * Bottom sheet on phones, centred dialog on ≥ md. Drag-to-dismiss, Esc,
 * focus trap, scroll lock, restores focus on close.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  hideTitle,
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  hideTitle?: boolean;
  dismissible?: boolean;
}) {
  const mounted = useHydrated();
  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();
  const drag = useDragControls();
  const calm = useCalmMotion();
  const wide = useMedia("(min-width: 768px)");

  useEffect(() => {
    if (!open) return;
    restore.current = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => {
      const first = panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current?.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel.current)?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissible) {
        e.stopPropagation();
        onClose();
      }
      if (e.key === "Tab" && panel.current) {
        const els = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
        if (!els.length) return;
        const first = els[0]!;
        const last = els[els.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
      restore.current?.focus?.();
    };
  }, [open, onClose, dismissible]);

  if (!mounted) return null;

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (dismissible && (info.offset.y > 120 || info.velocity.y > 600)) onClose();
  };

  const maxW = size === "sm" ? "md:max-w-sm" : size === "lg" ? "md:max-w-2xl" : "md:max-w-lg";

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center md:items-center md:p-6">
          <motion.div
            className="absolute inset-0 bg-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.18 } }}
            transition={{ duration: 0.28, ease: ease.out }}
            onClick={() => dismissible && onClose()}
            aria-hidden
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descId : undefined}
            tabIndex={-1}
            className={cn(
              "relative flex max-h-[92dvh] w-full flex-col overflow-hidden bg-surface shadow-3 outline-none",
              "rounded-t-xl md:rounded-xl",
              maxW,
            )}
            initial={calm ? { opacity: 0 } : wide ? { opacity: 0, scale: 0.96, y: 8 } : { y: "100%" }}
            animate={calm ? { opacity: 1 } : wide ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
            exit={
              calm
                ? { opacity: 0, transition: { duration: 0.12 } }
                : wide
                  ? { opacity: 0, scale: 0.97, y: 4, transition: { duration: 0.16, ease: ease.exit } }
                  : { y: "100%", transition: { duration: 0.26, ease: ease.drawer } }
            }
            transition={calm ? { duration: 0.12 } : wide ? { duration: 0.24, ease: ease.out } : { duration: 0.44, ease: ease.drawer }}
            drag={!wide && !calm && dismissible ? "y" : false}
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={onDragEnd}
          >
            <div
              className="flex shrink-0 touch-none justify-center pb-1 pt-2.5 md:hidden"
              onPointerDown={(e) => drag.start(e)}
              aria-hidden
            >
              <span className="h-1.5 w-10 rounded-full bg-line-strong" />
            </div>
            <div className={cn("flex shrink-0 items-start gap-3 px-5 pb-2 pt-1 md:pt-5", hideTitle && "sr-only")}>
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-xl font-semibold text-ink">
                  {title}
                </h2>
                {description && (
                  <div id={descId} className="mt-1 text-[15px] leading-6 text-ink-3">
                    {description}
                  </div>
                )}
              </div>
              {dismissible && (
                <IconButton label="Close" variant="quiet" size="sm" onClick={onClose} className="-mr-1">
                  <X className="size-4" />
                </IconButton>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
            {footer && <div className="shrink-0 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 hairline-t">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
