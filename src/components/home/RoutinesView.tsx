"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { spring, useCalmMotion } from "@/lib/motion";
import { setState, uid, useStore, type Routine, type State } from "@/lib/store";
import { LargeTitle } from "./LargeTitle";

const selRoutines = (s: State) => s.routines;
const selQuiet = (s: State) => s.notifications.quietHours;
const BUILT_IN = new Set(["r1", "r2", "r3"]);

const IFS = ["Deadline in 3 days", "Deadline in 7 days", "Deadline in 14 days", "New 90%+ match", "Missing document", "Draft not touched for 3 days"];
const THENS = [
  "Remind me at 7 pm and open the draft",
  "Notify me once a day, never at night",
  "Nudge me on Saturday morning",
  "Show it at the top of Home",
];

/** Routines (Dashboard 6.5): small IF → THEN automations. Per-type notification control lives here (n24). */
export function RoutinesView() {
  const routines = useStore(selRoutines);
  const quiet = useStore(selQuiet);
  const calm = useCalmMotion();
  const [open, setOpen] = useState(false);

  const toggle = (id: string) => setState((s) => ({ ...s, routines: s.routines.map((r) => (r.id === id ? { ...r, on: !r.on } : r)) }));
  const remove = (r: Routine) => {
    setState((s) => ({ ...s, routines: s.routines.filter((x) => x.id !== r.id) }));
    toast("Routine removed", {
      tone: "info",
      action: { label: "Undo", onClick: () => setState((s) => ({ ...s, routines: [...s.routines, r] })) },
    });
  };

  return (
    <div className="mx-auto max-w-2xl">
      <LargeTitle back="/app" backLabel="Home" title="Routines" size="page" subtitle="Small automations that run quietly for you." />

      <ul className="flex flex-col gap-3.5">
        <AnimatePresence initial={false}>
          {routines.map((r) => (
            <motion.li
              key={r.id}
              layout={!calm}
              initial={{ opacity: 0, y: calm ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={spring.gentle}
              className="flex flex-col gap-2.5 rounded-lg bg-surface p-4 shadow-1"
            >
              <div className="flex items-center gap-3">
                <span className="w-9 text-[12px] font-bold tracking-[0.04em] text-ink-3">IF</span>
                <span className="min-w-0 flex-1 text-[16px] font-[650] text-ink">{r.if}</span>
                <RoutineSwitch on={r.on} label={`${r.if}: ${r.then}`} onToggle={() => toggle(r.id)} />
              </div>
              <div className="flex items-center gap-3">
                <span className="w-9 text-[12px] font-bold tracking-[0.04em] text-accent-soft-ink">THEN</span>
                <span className="min-w-0 flex-1 text-[15px] text-ink-2">{r.then}</span>
                {!BUILT_IN.has(r.id) && (
                  <button
                    type="button"
                    onClick={() => remove(r)}
                    aria-label={`Remove routine: ${r.if}`}
                    className="-my-2 grid size-11 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
                  >
                    <Trash2 aria-hidden className="size-[18px]" />
                  </button>
                )}
              </div>
              <span className="sr-only">{r.on ? "On" : "Off"}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      {routines.length === 0 && (
        <p className="rounded-lg bg-surface p-5 text-[15px] leading-[21px] text-ink-3 shadow-1">No routines yet. Add one and we’ll handle the reminder for you.</p>
      )}

      <Button variant="secondary" block icon={<Plus />} className="mt-3.5" onClick={() => setOpen(true)}>
        New routine
      </Button>

      <p className="mt-5 px-1 text-[13px] leading-[18px] text-ink-3">
        Routines respect your quiet hours{quiet.on ? ` (${quiet.from}–${quiet.to})` : ""}. Nothing is ever sent by SMS or WhatsApp.
      </p>

      <NewRoutineSheet open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function RoutineSwitch({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => {
        haptic("select");
        onToggle();
      }}
      className={cn(
        "relative flex h-8 w-[52px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-200 before:absolute before:-inset-[6px] before:content-['']",
        on ? "justify-end bg-accent" : "justify-start bg-surface-2 shadow-[inset_0_0_0_1px_var(--pv-line)]",
      )}
    >
      <motion.span layout transition={spring.snappy} className="block size-[26px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.2)]" />
    </button>
  );
}

function NewRoutineSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [cond, setCond] = useState(IFS[0]!);
  const [act, setAct] = useState(THENS[0]!);

  const save = () => {
    setState((s) => ({ ...s, routines: [...s.routines, { id: uid("r"), if: cond, then: act, on: true }] }));
    toast("Routine on");
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New routine"
      description="Pick when it runs and what it does. You can switch it off anytime."
      footer={
        <Button block onClick={save}>
          Turn on routine
        </Button>
      }
    >
      <fieldset className="mt-2">
        <legend className="mb-2.5 text-[12px] font-bold tracking-[0.04em] text-ink-3">IF</legend>
        <ChoiceList name="routine-if" options={IFS} value={cond} onChange={setCond} />
      </fieldset>
      <fieldset className="mt-5">
        <legend className="mb-2.5 text-[12px] font-bold tracking-[0.04em] text-accent-soft-ink">THEN</legend>
        <ChoiceList name="routine-then" options={THENS} value={act} onChange={setAct} />
      </fieldset>
      <p className="mt-4 rounded-md bg-surface-2 p-3 text-[14px] leading-5 text-ink-2">
        <b className="font-semibold text-ink">Preview:</b> if {cond.toLowerCase()}, {act.charAt(0).toLowerCase() + act.slice(1)}.
      </p>
    </Sheet>
  );
}

function ChoiceList({ name, options, value, onChange }: { name: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {options.map((o) => (
        <label
          key={o}
          className={cn(
            "flex min-h-[52px] cursor-pointer items-center gap-3.5 rounded-[18px] border-[1.5px] bg-surface px-4 py-3 text-[16px] font-semibold text-ink transition-[border-color,box-shadow]",
            value === o ? "border-accent shadow-[0_0_0_4px_var(--pv-accent-soft)]" : "border-line",
          )}
        >
          <input
            type="radio"
            name={name}
            checked={value === o}
            onChange={() => {
              haptic("select");
              onChange(o);
            }}
            className="size-5 shrink-0 accent-[var(--pv-accent)]"
          />
          {o}
        </label>
      ))}
    </div>
  );
}
