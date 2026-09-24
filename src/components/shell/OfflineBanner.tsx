"use client";
import { AnimatePresence, motion } from "framer-motion";
import { WifiOff } from "lucide-react";
import { useOnline } from "@/lib/useOnline";

export function OfflineBanner() {
  const online = useOnline();
  return (
    <AnimatePresence>
      {!online && (
        <motion.div
          role="status"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          className="overflow-hidden bg-ink text-ink-inverse"
        >
          <p className="mx-auto flex max-w-[var(--pv-content-max)] items-center gap-2 px-4 py-2 text-[13px] font-medium sm:px-6 lg:px-10">
            <WifiOff aria-hidden className="size-4" /> You’re offline. Saved opportunities and your drafts still work.
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
