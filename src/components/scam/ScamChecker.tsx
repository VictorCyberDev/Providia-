"use client";
import { useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ClipboardPaste, ImageUp, Info, ShieldCheck, Sparkles, TriangleAlert, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { LargeTitle } from "@/components/home/LargeTitle";
import { checkText, SCAM_SIGNALS, SCAM_SIGNAL_ORDER, type ScamSignalId } from "@/data";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { ReportSheet } from "./ReportSheet";

const EXAMPLE =
  "Good news!! You are shortlisted for the Global Excellence Scholarship 2026. Pay ₦25,000 registration within 24 HOURS to secure your slot. Send to acct 0123456789. Enquiries: awards@globalexcellence.org";

type Result = { matched: ScamSignalId[]; verdict: "scam" | "careful" | "clear" };

const VERDICT = {
  scam: { title: "This looks like a scam", icon: TriangleAlert, ring: "bg-danger-soft text-danger" },
  careful: { title: "Be careful", icon: CircleAlert, ring: "bg-warning-soft text-warning" },
  clear: { title: "No warning signs found", icon: ShieldCheck, ring: "bg-accent-soft text-accent-soft-ink" },
} as const;

/**
 * Scam Shield checker (9.2 → 9.3). Heuristic, on-device (checkText). Shows which of the
 * 6 signs matched — icon + words, never colour alone — and says checks can be wrong.
 */
export function ScamChecker({ mode }: { mode: "public" | "app" }) {
  const calm = useCalmMotion();
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [shotNote, setShotNote] = useState(false);
  const [report, setReport] = useState({ n: 0, open: false });
  const fileRef = useRef<HTMLInputElement>(null);
  const areaId = useId();
  const hintId = useId();

  const run = () => {
    if (!text.trim()) return;
    const r = checkText(text);
    setResult(r);
    haptic(r.verdict === "scam" ? "warning" : r.verdict === "clear" ? "success" : "select");
    window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
  };
  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) setText(t);
      else toast("Your clipboard is empty.", { tone: "info" });
    } catch {
      toast("Your browser blocked paste. Long-press the box and choose Paste.", { tone: "info" });
    }
  };
  const reset = () => {
    setResult(null);
    setText("");
    setShotNote(false);
  };

  const wrap = mode === "public" ? "mx-auto w-full max-w-[640px] px-5 pb-40 pt-6 sm:px-6 lg:pb-20 lg:pt-12" : "mx-auto max-w-[640px] pb-44 lg:pb-10";
  const bar = cn(
    "fixed inset-x-0 z-[45] flex flex-col gap-2.5 border-t border-line bg-[color-mix(in_srgb,var(--pv-bg)_92%,transparent)] px-5 pt-3.5 backdrop-blur-[20px] lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none",
    mode === "app" ? "bottom-[calc(var(--pv-tabbar-h)+env(safe-area-inset-bottom))] pb-3.5" : "bottom-0 pb-[max(14px,env(safe-area-inset-bottom))]",
  );
  const fade = { initial: { opacity: 0, y: calm ? 0 : 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: calm ? 0.12 : 0.24 } };

  return (
    <div className={wrap}>
      <AnimatePresence mode="wait" initial={false}>
        {!result ? (
          <motion.div key="input" {...fade}>
            {mode === "app" ? (
              <LargeTitle back="/app" backLabel="Home" title="Is it real?" size="page" eyebrow="Check this scholarship" />
            ) : (
              <header className="mb-5">
                <p className="text-[15px] font-semibold text-accent-soft-ink">Scam Shield · Check this scholarship</p>
                <h1 className="mt-1 text-[30px] font-[720] leading-[35px] tracking-[-0.03em] text-ink lg:text-[40px] lg:leading-[46px]">Is it real?</h1>
              </header>
            )}
            <label htmlFor={areaId} className="mb-4 block text-[16px] leading-[23px] text-ink-3">
              Paste a link, or a WhatsApp or email message you received. We’ll check it in seconds.
            </label>
            <textarea
              id={areaId}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-describedby={hintId}
              rows={6}
              placeholder="e.g. “Congratulations! You’ve been selected…”"
              className="block min-h-40 w-full resize-y rounded-[20px] border-[1.5px] border-line bg-surface p-4 text-[16px] leading-[23px] text-ink placeholder:text-ink-3 focus:border-accent focus:shadow-[0_0_0_4px_var(--pv-accent-soft)] focus-visible:outline-none"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <ToolChip icon={<ClipboardPaste />} onClick={() => void paste()}>
                Paste
              </ToolChip>
              <ToolChip icon={<ImageUp />} onClick={() => fileRef.current?.click()}>
                Screenshot
              </ToolChip>
              <ToolChip icon={<Sparkles />} onClick={() => setText(EXAMPLE)}>
                Try an example message
              </ToolChip>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  if (e.target.files?.length) setShotNote(true);
                  e.target.value = "";
                }}
              />
            </div>
            {shotNote && (
              <p role="status" className="mt-3 flex items-start gap-2.5 rounded-[14px] bg-info-soft px-3.5 py-3 text-[14px] leading-5 text-ink-2">
                <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-info" />
                Reading text from screenshots arrives in a later version. For now, type or paste the words from it. Your image wasn’t uploaded.
              </p>
            )}
            <p id={hintId} className="mt-4 text-[13px] leading-[18px] text-ink-3">
              Checked on this device. Don’t paste passwords, PINs or card numbers.
            </p>
            <div className={bar}>
              <Button block onClick={run} disabled={!text.trim()}>
                Check it
              </Button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="result" {...fade}>
            {mode === "app" && <div className="h-2 lg:hidden" />}
            <Verdict r={result} />
            <div className={bar}>
              <Button variant={result.verdict === "clear" ? "secondary" : "danger"} block onClick={() => setReport((x) => ({ n: x.n + 1, open: true }))}>
                Report it to Providia
              </Button>
              <Button variant="text" block onClick={reset}>
                Done
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <ReportSheet key={report.n} open={report.open} onClose={() => setReport((x) => ({ ...x, open: false }))} kind="scam" context={{ subject: "message", excerpt: text.slice(0, 200) }} />
    </div>
  );
}

function Verdict({ r }: { r: Result }) {
  const v = VERDICT[r.verdict];
  const Icon = v.icon;
  const n = r.matched.length;
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col items-center gap-3 pt-2 text-center" role="status" aria-live="polite">
        <span className={cn("grid size-[76px] place-items-center rounded-full", v.ring)}>
          <Icon aria-hidden className="size-9" strokeWidth={2} />
        </span>
        <h1 className="text-[26px] font-[720] leading-[31px] tracking-[-0.03em] text-ink lg:text-[32px] lg:leading-[38px]">{v.title}</h1>
        <p className="text-[16px] leading-[23px] text-ink-3">
          {n} of our 6 warning signs matched.
        </p>
      </div>

      <ul aria-label="Warning signs" className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        {SCAM_SIGNAL_ORDER.map((id) => {
          const hit = r.matched.includes(id);
          return (
            <li
              key={id}
              className={cn(
                "flex items-center gap-2 rounded-[14px] px-3 py-2.5 text-[13px] font-semibold",
                hit ? "bg-danger-soft text-danger" : "bg-surface text-ink-3",
              )}
            >
              {hit ? <TriangleAlert aria-hidden className="size-4 shrink-0" /> : <Check aria-hidden className="size-4 shrink-0" />}
              <span>
                {SCAM_SIGNALS[id].label}
                <span className="sr-only">{hit ? " — matched" : " — not found"}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="px-1 text-[12px] text-ink-3">
        <TriangleAlert aria-hidden className="mr-1 inline size-3.5 -translate-y-px" /> matched · <Check aria-hidden className="mx-1 inline size-3.5 -translate-y-px" /> not found
      </p>

      {n > 0 && (
        <div className="rounded-[20px] bg-surface p-4 shadow-1">
          <h2 className="text-[15px] font-[650] text-ink">Why these matter</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {r.matched.map((id) => (
              <li key={id} className="text-[14px] leading-5 text-ink-2">
                <b className="font-semibold text-ink">{SCAM_SIGNALS[id].label}.</b> {SCAM_SIGNALS[id].explain}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="flex items-start gap-2.5 rounded-[14px] bg-surface-2 px-3.5 py-3 text-[14px] leading-5 text-ink-2">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>Automated checks can be wrong. If this is from a real organisation, find it on their official website yourself, not from a link in the message.</span>
      </p>
      <p className="flex items-start gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3 text-[14px] leading-5 text-accent-soft-ink">
        <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          <b className="font-semibold">Our rule:</b> Providia never asks for payment or bank details to apply, and we flag anyone who does.
        </span>
      </p>
    </div>
  );
}

function ToolChip({ icon, onClick, children }: { icon: React.ReactNode; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => {
        haptic("select");
        onClick();
      }}
      className="inline-flex h-11 items-center gap-1.5 rounded-full bg-surface px-4 text-[14px] font-semibold text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)] transition-transform hover:text-ink active:scale-[0.97] [&_svg]:size-4"
    >
      <span aria-hidden>{icon}</span>
      {children}
    </button>
  );
}
