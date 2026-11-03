"use client";
import { AI_ON, DEMO_MODE } from "@/lib/config";
import Link from "next/link";
import { createPortal } from "react-dom";
import { animate, motion, useDragControls, useMotionValue, useTransform, type PanInfo } from "framer-motion";
import { answerLocally } from "@/domain/ask/context";
import { useAskContext } from "./useAskContext";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowUp, Bell, CalendarClock, Moon, ShieldCheck, Sparkles, Workflow, X } from "lucide-react";
import { Segmented } from "@/components/ui/Segmented";
import { profileStrength, upcomingDeadlines } from "@/components/home/derive";
import { services } from "@/services";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { setState, useHydrated, useStore, type Routine, type State, type ThemePref } from "@/lib/store";

const selSettings = (s: State) => s.settings;
const selQuiet = (s: State) => s.notifications.quietHours;
const selPush = (s: State) => s.notifications.push;
const selRoutines = (s: State) => s.routines;
const selSaved = (s: State) => s.saved;
const selApps = (s: State) => s.applications;
const selProfile = (s: State) => s.profile;
const selVault = (s: State) => s.vault;
const selUnread = (s: State) => s.notices.reduce((n, x) => n + (x.read ? 0 : 1), 0);

const FOCUSABLE = 'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])';
/** Motion board: sheet token 380ms, emphasized. Exit is 30% faster with the exit curve. */
const OPEN = { duration: 0.38, ease: [0.3, 0, 0, 1] as const };
const SHUT = { duration: 0.266, ease: [0.4, 0, 1, 1] as const };
const PULL_ZONE = 80;
const SUGGESTED = ["What should I do next?", "Why is this a strong match?", "Do I have to pay to apply?"];

function routineSentence(r: Routine): string {
  if (r.id === "r1") return "when a deadline is 7 days away, remind me at 7 pm and open the draft.";
  const then = r.then.charAt(0).toLowerCase() + r.then.slice(1);
  return `when ${r.if.charAt(0).toLowerCase() + r.if.slice(1)}, ${then}.`;
}

/**
 * Quick Panel (Dashboard 6.3, Motion "Quick Panel"): drops down from the top.
 * Opened by the Ask pill (`open`) or by pulling down anywhere in the top 80px
 * on touch — it follows the finger and snaps open past 30% or above 0.5 px/ms,
 * with a haptic tick at the snap point. Closes on Esc, the overlay, the close
 * button or dragging it back up. Focus-trapped dialog.
 */
export function QuickPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const hydrated = useHydrated();
  const calm = useCalmMotion();
  const [pulled, setPulled] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const isOpen = open || pulled;
  const mounted = isOpen || dragging || closing;

  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const height = useRef(0);
  const byGesture = useRef(false);
  const y = useMotionValue(-2000);
  const fade = useMotionValue(1);
  const overlay = useTransform([y, fade], ([yy, f]) => Math.max(0, Math.min(1, 1 + (yy as number) / (height.current || 600))) * (f as number));
  const drag = useDragControls();
  const titleId = useId();

  const measure = () => {
    const h = panel.current?.offsetHeight ?? 0;
    if (h) height.current = h;
    return height.current || 600;
  };

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    const done = () => {
      setClosing(false);
      setPulled(false);
      byGesture.current = false;
      onClose();
    };
    if (calm) void animate(fade, 0, { duration: 0.12 }).then(done);
    else void animate(y, -measure() - 24, SHUT).then(done);
  }, [calm, closing, fade, onClose, y]);

  /* Open from the Ask pill: slide in from above (or fade under reduced motion). */
  useLayoutEffect(() => {
    if (!isOpen || byGesture.current) return;
    const h = measure();
    if (calm) {
      y.set(0);
      fade.set(0);
      void animate(fade, 1, { duration: 0.12 });
    } else {
      fade.set(1);
      y.set(-h - 24);
      void animate(y, 0, OPEN);
    }
  }, [isOpen, calm, y, fade]);

  /* Keep the height fresh while the panel is up (answers stream in and grow it). */
  useLayoutEffect(() => {
    if (mounted) measure();
  });

  /* Pull-down gesture on touch, anywhere in the top 80px while the page is at the top. */
  const live = useRef({ isOpen, calm });
  useEffect(() => {
    live.current = { isOpen, calm };
  });
  useEffect(() => {
    let start: { x: number; y: number; t: number } | null = null;
    let capturing = false;
    let ticked = false;
    let last = { y: 0, t: 0, v: 0 };

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1 || live.current.isOpen) return;
      const target = e.target as HTMLElement | null;
      if (t.clientY > PULL_ZONE || target?.closest("input,textarea,select,[role=dialog],[data-no-pull]")) return;
      if (document.querySelector("[role=dialog][aria-modal=true]")) return;
      start = { x: t.clientX, y: t.clientY, t: e.timeStamp };
      last = { y: t.clientY, t: e.timeStamp, v: 0 };
      capturing = false;
      ticked = false;
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!start || !t) return;
      const dy = t.clientY - start.y;
      const dx = t.clientX - start.x;
      if (!capturing) {
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || window.scrollY > 2) {
          start = null;
          return;
        }
        capturing = true;
        byGesture.current = true;
        restore.current = document.activeElement as HTMLElement | null;
        fade.set(1);
        setDragging(true);
      }
      e.preventDefault();
      const dt = Math.max(1, e.timeStamp - last.t);
      last = { y: t.clientY, t: e.timeStamp, v: (t.clientY - last.y) / dt };
      const h = height.current || window.innerHeight * 0.8;
      y.set(Math.min(0, -h + dy));
      const past = dy / h > 0.3;
      if (past && !ticked) {
        ticked = true;
        haptic("select");
      } else if (!past) ticked = false;
    };
    const onEnd = () => {
      if (!start) return;
      const wasCapturing = capturing;
      start = null;
      capturing = false;
      if (!wasCapturing) return;
      const h = height.current || window.innerHeight * 0.8;
      const progress = (h + y.get()) / h;
      if (progress > 0.3 || last.v > 0.5) {
        if (!ticked) haptic("select");
        setPulled(true);
        setDragging(false);
        void animate(y, 0, OPEN);
      } else {
        void animate(y, -h - 24, SHUT).then(() => {
          setDragging(false);
          byGesture.current = false;
        });
      }
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [y, fade]);

  /* Dialog behaviour: scroll lock, Esc, focus trap, focus restore. */
  useEffect(() => {
    if (!isOpen) return;
    if (!byGesture.current) restore.current = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => panel.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
      if (e.key === "Tab" && panel.current) {
        const els = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
        if (!els.length) return;
        const first = els[0]!;
        const lastEl = els[els.length - 1]!;
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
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
  }, [isOpen, close]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const h = measure();
    if (info.offset.y < -h * 0.3 || info.velocity.y < -500) close();
    else void animate(y, 0, OPEN);
  };

  if (!hydrated || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[75]" data-no-pull>
      <motion.div aria-hidden className="absolute inset-0 bg-overlay" style={{ opacity: overlay }} onClick={close} />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{ y, opacity: fade }}
        drag={isOpen && !calm ? "y" : false}
        dragListener={false}
        dragControls={drag}
        dragConstraints={{ top: -2000, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.08 }}
        dragMomentum={false}
        onDragEnd={onDragEnd}
        className="absolute inset-x-0 top-0 mx-auto flex bg-[color-mix(in_srgb,var(--pv-bg)_93%,transparent)] max-h-[min(92dvh,860px)] w-full max-w-[560px] flex-col rounded-b-[32px] shadow-[0_20px_50px_-10px_rgb(0_0_0/0.35)] outline-none"
      >
        <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-[max(16px,calc(env(safe-area-inset-top)+12px))]" onPointerDown={(e) => isOpen && drag.start(e)}>
          <h2 id={titleId} className="text-[22px] font-[720] tracking-[-0.02em] text-ink">
            Quick Panel
          </h2>
          <button
            type="button"
            aria-label="Close Quick Panel"
            onClick={close}
            className="grid size-11 place-items-center rounded-full bg-surface-2 text-ink transition-transform active:scale-[0.92]"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-2">
          <PanelBody onNavigate={close} />
        </div>
        <div className="flex h-9 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing" onPointerDown={(e) => isOpen && drag.start(e)} aria-hidden>
          <span className="h-[5px] w-10 rounded-full bg-ink-3 opacity-40" />
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}

function PanelBody({ onNavigate }: { onNavigate: () => void }) {
  const settings = useStore(selSettings);
  const quiet = useStore(selQuiet);
  const push = useStore(selPush);
  const routines = useStore(selRoutines);
  const saved = useStore(selSaved);
  const apps = useStore(selApps);
  const profile = useStore(selProfile);
  const vault = useStore(selVault);
  const unread = useStore(selUnread);
  const upcoming = useMemo(() => upcomingDeadlines(saved, apps).slice(0, 3), [saved, apps]);
  const strength = useMemo(() => profileStrength(profile, vault).pct, [profile, vault]);
  const onRoutines = routines.filter((r) => r.on);
  const setSettings = (patch: Partial<State["settings"]>) => setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  return (
    <div className="flex flex-col gap-3 pb-1">
      {AI_ON && <AskBox />}

      <div className="grid grid-cols-4 gap-2">
        <Tile href="/app/routines" onNavigate={onNavigate} on={onRoutines.length > 0} icon={<Workflow />} label="Routines" state={onRoutines.length ? `${onRoutines.length} on` : "Off"} />
        <Tile
          on={quiet.on}
          icon={<Moon />}
          label="Quiet hours"
          state={quiet.on ? "On" : "Off"}
          onToggle={() => setState((s) => ({ ...s, notifications: { ...s.notifications, quietHours: { ...s.notifications.quietHours, on: !s.notifications.quietHours.on } } }))}
        />
        <Tile href="/app/notifications" onNavigate={onNavigate} on={push} icon={<Bell />} label="Reminders" state={unread ? `${unread} new` : push ? "On" : "In-app"} />
        <Tile href="/app/check" onNavigate={onNavigate} on={false} icon={<ShieldCheck />} label="Check a link" state="Scam Shield" />
      </div>

      <section aria-label="Upcoming deadlines" className="rounded-[22px] bg-surface py-1.5">
        {upcoming.length ? (
          upcoming.map((u, i) => (
            <Link
              key={u.o.id}
              href={`/app/s/${u.o.slug}`}
              onClick={onNavigate}
              className={cn("flex min-h-11 items-center gap-3 px-4 py-2.5 hover:bg-surface-2", i > 0 && "hairline-t")}
            >
              <CalendarClock aria-hidden className="size-[18px] shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1 truncate text-[15px] font-[560] text-ink">{u.o.shortTitle}</span>
              <span
                className={cn(
                  "tabular inline-flex h-6 shrink-0 items-center rounded-full px-[9px] text-[12px] font-semibold",
                  u.days <= 7 ? "bg-warning-soft text-warning" : "bg-surface-2 text-ink-2",
                )}
              >
                {u.days === 0 ? "Today" : `${u.days} ${u.days === 1 ? "day" : "days"}`}
              </span>
            </Link>
          ))
        ) : (
          <p className="px-4 py-3 text-[14px] leading-5 text-ink-3">No deadlines yet. Save a scholarship and it shows up here.</p>
        )}
      </section>

      <p className="flex items-start gap-2.5 rounded-[20px] bg-surface px-4 py-3.5 text-[14px] leading-5 text-ink">
        <Workflow aria-hidden className="mt-0.5 size-[18px] shrink-0 text-accent-soft-ink" />
        {onRoutines[0] ? (
          <span>
            <b className="font-semibold">Routine on:</b> {routineSentence(onRoutines[0])}
          </span>
        ) : (
          <span>No routines are on. Turn one on in Routines and we’ll remind you before deadlines.</span>
        )}
      </p>

      <p className="px-1 text-[14px] leading-5 text-ink-2">
        Profile {strength}% done.{" "}
        {strength < 100 && (
          <>
            Finish anytime from{" "}
            <Link href="/app" onClick={onNavigate} className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
              Home
            </Link>
            .
          </>
        )}
      </p>

      <details className="group rounded-[20px] bg-surface px-4">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
          This device
          <span className="text-[13px] font-medium text-ink-3 group-open:hidden">Theme, motion, text size</span>
        </summary>
        <div className="flex flex-col gap-3 pb-4">
          <Row label="Theme">
            <Segmented<ThemePref>
              label="Theme"
              value={settings.theme}
              onChange={(v) => setSettings({ theme: v })}
              options={[
                { value: "system", label: "Auto" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
            />
          </Row>
          <Row label="Text size">
            <Segmented<"1" | "1.1" | "1.2">
              label="Text size"
              value={String(settings.textScale) as "1" | "1.1" | "1.2"}
              onChange={(v) => setSettings({ textScale: Number(v) as 1 | 1.1 | 1.2 })}
              options={[
                { value: "1", label: "A" },
                { value: "1.1", label: "A+" },
                { value: "1.2", label: "A++" },
              ]}
            />
          </Row>
          <Row label="Reduce motion">
            <Segmented<"system" | "reduce">
              label="Reduce motion"
              value={settings.motion}
              onChange={(v) => setSettings({ motion: v })}
              options={[
                { value: "system", label: "Off" },
                { value: "reduce", label: "On" },
              ]}
            />
          </Row>
        </div>
      </details>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[14px] font-medium text-ink-2">{label}</span>
      {children}
    </div>
  );
}

function Tile({
  on,
  icon,
  label,
  state,
  href,
  onNavigate,
  onToggle,
}: {
  on: boolean;
  icon: ReactNode;
  label: string;
  state: string;
  href?: string;
  onNavigate?: () => void;
  onToggle?: () => void;
}) {
  const cls = cn(
    "flex h-[84px] flex-col items-center justify-center gap-1.5 rounded-[20px] px-1 text-center transition-[background-color,transform] duration-100 active:scale-[0.97] [&_svg]:size-[22px]",
    on ? "bg-accent text-accent-ink" : "bg-surface text-ink",
  );
  const inner = (
    <>
      <span aria-hidden>{icon}</span>
      <span className="text-[12px] font-[650] leading-[14px]">{label}</span>
      <span className={cn("text-[11px] leading-[13px]", on ? "opacity-85" : "text-ink-3")}>{state}</span>
    </>
  );
  if (href)
    return (
      <Link href={href} onClick={onNavigate} className={cls}>
        {inner}
      </Link>
    );
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        haptic("select");
        onToggle?.();
      }}
      className={cls}
    >
      {inner}
    </button>
  );
}

/** Ask anything: streams an answer from services.ai.ask (Groq, via /api/ai). */
function AskBox() {
  const context = useAskContext();
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const inputId = useId();

  useEffect(() => () => ctl.current?.abort(), []);

  const ask = (question: string) => {
    const text = question.trim();
    if (!text) return;
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setAsked(text);
    setAnswer("");
    setQ("");
    // Questions we can answer exactly from what is on screen are answered from it, not guessed by a model.
    const local = answerLocally(text, context);
    if (local) {
      setAnswer(local);
      setBusy(false);
      return;
    }
    setBusy(true);
    void services.ai
      .ask(text, { opportunityId: context.opportunityId, context }, { signal: c.signal, onToken: (t) => setAnswer((a) => a + t) })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    haptic("tap");
    ask(q);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <form onSubmit={onSubmit} className="flex items-center gap-2.5 rounded-full bg-surface py-1.5 pl-4 pr-1.5 shadow-1 focus-within:shadow-[0_0_0_3px_var(--pv-focus)]">
        <Sparkles aria-hidden className="size-5 shrink-0 text-accent-soft-ink" />
        <label htmlFor={inputId} className="sr-only">
          Ask anything about scholarships
        </label>
        <input
          id={inputId}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ask anything about scholarships…"
          enterKeyHint="send"
          autoComplete="off"
          className="h-10 min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
        />
        <button
          type="submit"
          aria-label="Send question"
          disabled={!q.trim()}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition-[transform,opacity] active:scale-[0.92] disabled:opacity-40"
        >
          <ArrowUp aria-hidden className="size-5" />
        </button>
      </form>

      {asked ? (
        <div className="rounded-[20px] bg-surface p-4">
          <p className="text-[13px] font-semibold text-ink-3">You asked: {asked}</p>
          {DEMO_MODE && <p className="mt-2 text-[12px] font-bold uppercase tracking-[0.05em] text-accent-soft-ink">Sample answer — demo build</p>}
          <p aria-live="polite" aria-busy={busy} className="mt-1 min-h-10 text-[15px] leading-[22px] text-ink">
            {answer}
            {busy && <span aria-hidden className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-accent" />}
          </p>
        </div>
      ) : (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar">
          {SUGGESTED.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => ask(s)}
              className="h-11 shrink-0 rounded-full bg-surface px-4 text-[14px] font-semibold text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)] hover:text-ink"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
