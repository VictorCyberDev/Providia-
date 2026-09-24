"use client";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronLeft, ChevronRight, Copy, Info, ListOrdered, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { cn } from "@/lib/cn";
import { DEMO_MODE } from "@/lib/config";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { BANDS, GRADES, POINTS, cgpa, classOf, convert, fmt, gpa, newCourse, newSemester, nextLabel, sampleSemesters, type Grade, type Scale, type Semester } from "./cgpa";
import { GradePickerSheet } from "./GradePicker";

const KEY = "pv:cgpa:v1";
/** EEE 401 → EEE 402 when duplicating a first semester into the second. */
const bumpCode = (code: string) => code.replace(/(\d+)$/, (d) => String(Number(d) + 1).padStart(d.length, "0"));
type Saved = { scale: Scale; semesters: Semester[] };

function loadSaved(fallbackScale: Scale): Saved {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Saved;
      if (s.semesters?.length) return s;
    }
  } catch {
    /* ignore */
  }
  return { scale: fallbackScale, semesters: [newSemester("100 level · 1st semester")] };
}

/**
 * CGPA calculator (5.10–5.12). Course · units · grade (3 columns, grade is a picker),
 * semesters with add/duplicate, a live CGPA pill pinned in the thumb zone, and a result
 * view where the raw value is primary and any conversion is labelled "a guide" (n16).
 * Used by the onboarding sheet and /app/tools/cgpa. Work in progress is kept on this device.
 */
export function CgpaCalculator({
  variant = "page",
  initialScale = 5,
  onSave,
  saveLabel = "Save to profile",
}: {
  variant?: "page" | "sheet";
  initialScale?: Scale;
  onSave: (value: number, scale: Scale) => void;
  saveLabel?: string;
}) {
  const [state, setState] = useState<Saved>(() => loadSaved(initialScale));
  const [view, setView] = useState<"semester" | "list" | "result">("semester");
  const [active, setActive] = useState(() => Math.max(0, state.semesters.length - 1));
  const [picker, setPicker] = useState<{ sem: number; course: number } | null>(null);
  const calm = useCalmMotion();
  const { scale, semesters } = state;

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [state]);

  const total = useMemo(() => cgpa(semesters, scale), [semesters, scale]);
  const before = useMemo(() => (semesters.length > 1 ? cgpa(semesters.slice(0, -1), scale) : null), [semesters, scale]);
  const delta = before?.value != null && total.value != null ? total.value - before.value : null;
  const cls = classOf(total.value, scale);
  const other: Scale = scale === 5 ? 4 : 5;
  const sem = semesters[Math.min(active, semesters.length - 1)]!;
  const semUnits = sem.courses.reduce((n, c) => n + (c.units > 0 ? c.units : 0), 0);

  const update = (fn: (s: Semester[]) => Semester[]) => setState((x) => ({ ...x, semesters: fn(x.semesters) }));
  const patchCourse = (si: number, ci: number, p: Partial<Semester["courses"][number]>) =>
    update((ss) => ss.map((s, i) => (i !== si ? s : { ...s, courses: s.courses.map((c, j) => (j === ci ? { ...c, ...p } : c)) })));

  const gradeOptions = GRADES[scale].map((g) => ({ value: g, sub: `${POINTS[scale][g]} pts · ${BANDS[scale][g]}` }));

  const motionProps = calm ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } } : { initial: { opacity: 0, x: 24 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -24 } };

  /* ---------- Live pill (thumb zone): above the tab bar and the Ask pill on phones ---------- */
  const stickyCls = cn(
    "z-30",
    variant === "sheet" ? "sticky bottom-0 -mx-5 bg-gradient-to-t from-surface from-75% to-transparent px-5 pb-1 pt-4" : "sticky bottom-[calc(var(--pv-tabbar-h)+env(safe-area-inset-bottom)+74px)] pt-4 lg:bottom-6",
  );
  const pill = (
    <div className={stickyCls}>
      <button
        type="button"
        onClick={() => setView(view === "result" ? "semester" : "result")}
        aria-live="polite"
        aria-label={`Cumulative GPA ${fmt(total.value)} on a ${scale}.0 scale${cls ? `, ${cls.label}` : ""}. ${view === "result" ? "Back to courses" : "See result"}`}
        className="flex w-full items-center gap-4 rounded-lg bg-ink px-5 py-3.5 text-left text-ink-inverse shadow-2 transition-transform active:scale-[0.98] dark:bg-surface-3 dark:text-ink dark:shadow-[0_0_0_1px_var(--pv-line-strong),0_16px_40px_-8px_rgb(0_0_0/0.6)]"
        data-testid="cgpa-pill"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium opacity-75">Cumulative GPA · {scale}.0 scale</span>
          <span className="block truncate text-[15px] font-semibold">
            {cls ? cls.label : "Add grades to see it"}
            {delta !== null && Math.abs(delta) >= 0.005 && (
              <span className="ml-2 font-medium opacity-70">
                {delta > 0 ? "+" : "−"}
                {Math.abs(delta).toFixed(2)} this semester
              </span>
            )}
          </span>
        </span>
        <motion.span key={fmt(total.value)} initial={calm ? false : { scale: 1.15, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }} className="tabular text-[34px] font-[720] leading-none tracking-[-0.02em]">
          {fmt(total.value)}
        </motion.span>
        {view === "result" ? <ChevronDown aria-hidden className="size-5 opacity-70" /> : <ChevronRight aria-hidden className="size-5 opacity-70" />}
      </button>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<"5" | "4">
          label="Grading scale"
          value={String(scale) as "5" | "4"}
          onChange={(v) => setState((x) => ({ ...x, scale: Number(v) as Scale }))}
          options={[
            { value: "5", label: "5.0 scale" },
            { value: "4", label: "4.0 scale" },
          ]}
          className="[&>button]:whitespace-nowrap"
        />
        {view !== "list" && (
          <Button variant="quiet" size="sm" icon={<ListOrdered strokeWidth={1.8} />} onClick={() => setView("list")} data-testid="cgpa-semesters">
            {semesters.length} {semesters.length === 1 ? "semester" : "semesters"}
          </Button>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {view === "semester" && (
          <motion.section key={`sem-${sem.id}`} {...motionProps} transition={{ duration: 0.2 }} className="flex flex-col gap-3" aria-label={sem.label}>
            <div className="flex items-center gap-2.5">
              <input
                aria-label="Semester name"
                value={sem.label}
                onChange={(e) => update((ss) => ss.map((s, i) => (i === active ? { ...s, label: e.target.value } : s)))}
                className="min-w-0 flex-1 rounded-sm bg-transparent px-1 py-1 text-[17px] font-[650] text-ink hover:bg-surface-2 focus:bg-surface-2"
              />
              <Badge>{semUnits} units</Badge>
            </div>
            <div className="overflow-hidden rounded-lg bg-surface shadow-1">
              <div className="grid grid-cols-[1.6fr_0.8fr_0.9fr_36px] gap-2 bg-surface-2 px-3.5 py-2.5 text-[12px] font-[650] uppercase tracking-[0.04em] text-ink-3" aria-hidden>
                <span>Course</span>
                <span>Units</span>
                <span>Grade</span>
                <span />
              </div>
              <ul>
                {sem.courses.map((c, ci) => (
                  <li key={c.id} className="grid grid-cols-[1.6fr_0.8fr_0.9fr_36px] items-center gap-2 px-3.5 py-2 hairline-t">
                    <input
                      aria-label={`Course ${ci + 1} code`}
                      placeholder={`Course ${ci + 1}`}
                      value={c.code}
                      onChange={(e) => patchCourse(active, ci, { code: e.target.value.toUpperCase() })}
                      className="h-11 min-w-0 rounded-[10px] bg-bg px-2.5 text-[15px] font-[560] text-ink placeholder:font-normal placeholder:text-ink-3"
                    />
                    <input
                      aria-label={`Course ${ci + 1} units`}
                      inputMode="numeric"
                      value={c.units || ""}
                      placeholder="0"
                      onChange={(e) => patchCourse(active, ci, { units: Math.min(12, Number(e.target.value.replace(/\D/g, "")) || 0) })}
                      className="tabular h-11 min-w-0 rounded-[10px] bg-bg px-2 text-center text-[15px] text-ink placeholder:text-ink-3"
                    />
                    <button
                      type="button"
                      onClick={() => setPicker({ sem: active, course: ci })}
                      aria-label={`Course ${ci + 1} grade: ${c.grade ?? "not set"}. Change`}
                      className={cn(
                        "flex h-11 items-center justify-center gap-1 rounded-[10px] text-[16px] font-bold transition-transform active:scale-[0.96]",
                        c.grade === "A" ? "bg-accent-soft text-accent-soft-ink" : c.grade ? "bg-bg text-ink" : "bg-bg text-ink-3",
                      )}
                      data-testid="grade-button"
                    >
                      {c.grade ?? "Pick"}
                      <ChevronDown aria-hidden className="size-3.5 opacity-60" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove course ${ci + 1}`}
                      onClick={() => update((ss) => ss.map((s, i) => (i === active ? { ...s, courses: s.courses.filter((_, j) => j !== ci) } : s)))}
                      className="grid size-9 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-danger"
                    >
                      <Trash2 aria-hidden className="size-4" strokeWidth={1.8} />
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => {
                  update((ss) => ss.map((s, i) => (i === active ? { ...s, courses: [...s.courses, newCourse()] } : s)));
                  haptic("tap");
                }}
                className="flex h-12 w-full items-center justify-center gap-2 text-[15px] font-semibold text-accent-soft-ink hairline-t hover:bg-surface-2"
              >
                <Plus aria-hidden className="size-4" strokeWidth={2} /> Add course
              </button>
            </div>
            <p className="text-[13px] leading-[18px] text-ink-3">
              This semester: <b className="tabular font-semibold text-ink-2">GPA {fmt(gpa(sem.courses, scale).value)}</b> · Grade points: {GRADES[scale].map((g) => `${g}${POINTS[scale][g]}`).join(" ")}
            </p>
            {DEMO_MODE && semesters.length === 1 && !sem.courses.some((c) => c.grade) && (
              <button type="button" className="self-start text-[13px] font-semibold text-ink-3 underline underline-offset-2" onClick={() => setState((x) => ({ ...x, semesters: sampleSemesters() }))}>
                Demo: fill with sample courses
              </button>
            )}
          </motion.section>
        )}

        {view === "list" && (
          <motion.section key="list" {...motionProps} transition={{ duration: 0.2 }} className="flex flex-col gap-3" aria-label="Semesters">
            <ul className="overflow-hidden rounded-lg bg-surface shadow-1 [&>li+li]:hairline-t">
              {semesters.map((s, i) => {
                const g = gpa(s.courses, scale);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActive(i);
                        setView("semester");
                      }}
                      className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-ink">{s.label || `Semester ${i + 1}`}</span>
                        <span className="block text-[13px] text-ink-3">
                          {s.courses.length} {s.courses.length === 1 ? "course" : "courses"} · {g.units} units
                        </span>
                      </span>
                      <span className="tabular text-[20px] font-[700] text-ink">{fmt(g.value)}</span>
                      <ChevronRight aria-hidden className="size-4 text-ink-3" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                variant="secondary"
                size="md"
                icon={<Plus strokeWidth={1.8} />}
                onClick={() => {
                  update((ss) => [...ss, newSemester(nextLabel(ss[ss.length - 1]?.label))]);
                  setActive(semesters.length);
                  setView("semester");
                }}
                data-testid="add-semester"
              >
                Add semester
              </Button>
              <Button
                variant="secondary"
                size="md"
                icon={<Copy strokeWidth={1.8} />}
                onClick={() => {
                  update((ss) => {
                    const last = ss[ss.length - 1]!;
                    return [...ss, { id: Math.random().toString(36).slice(2, 9), label: nextLabel(last.label), courses: last.courses.map((c) => ({ ...newCourse(bumpCode(c.code), c.units), grade: null })) }];
                  });
                  setActive(semesters.length);
                  setView("semester");
                }}
              >
                Duplicate last
              </Button>
            </div>
            <p className="text-[13px] leading-[18px] text-ink-3">Duplicate copies the course list and units, with grades left blank.</p>
          </motion.section>
        )}

        {view === "result" && (
          <motion.section key="result" {...motionProps} transition={{ duration: 0.2 }} className="flex flex-col gap-4" aria-label="Your result">
            <Button variant="text" size="sm" icon={<ChevronLeft strokeWidth={1.8} />} onClick={() => setView("semester")} className="-ml-2 self-start">
              Back to courses
            </Button>
            <div className="rounded-xl bg-surface p-6 text-center shadow-1">
              <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">Cumulative GPA</p>
              <p className="tabular mt-1 text-[56px] font-[740] leading-[60px] tracking-[-0.03em] text-ink">{fmt(total.value)}</p>
              <p className="mt-1 text-[17px] font-[650] text-accent-soft-ink">{cls?.label ?? "Add grades to see your class"}</p>
              <p className="mt-0.5 text-[13px] text-ink-3">on a {scale}.0 scale, as your school reports it</p>
            </div>
            <dl className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg bg-surface p-4 shadow-1">
                <dt className="text-[13px] text-ink-3">On a {other}.0 scale</dt>
                <dd className="tabular mt-1 text-[24px] font-[700] text-ink">{total.value === null ? "–" : fmt(convert(total.value, scale, other))}</dd>
                <dd className="mt-0.5 text-[12px] font-semibold text-warning">A guide, not official</dd>
              </div>
              <div className="rounded-lg bg-surface p-4 shadow-1">
                <dt className="text-[13px] text-ink-3">Units counted</dt>
                <dd className="tabular mt-1 text-[24px] font-[700] text-ink">{total.units}</dd>
              </div>
            </dl>
            <p className="flex gap-2.5 rounded-md bg-surface-2 px-4 py-3 text-[13px] leading-[18px] text-ink-2">
              <Info aria-hidden className="mt-px size-4 shrink-0 text-ink-3" strokeWidth={1.8} />
              Universities convert grades differently. We keep your CGPA and its scale exactly as your school reports them, and only show conversions as a guide.
            </p>
            <div className={stickyCls}>
              <Button
                block
                disabled={total.value === null}
                onClick={() => {
                  if (total.value === null) return;
                  haptic("success");
                  onSave(Math.round(total.value * 100) / 100, scale);
                }}
                data-testid="cgpa-save"
              >
                {saveLabel}
              </Button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {view !== "result" && pill}

      <GradePickerSheet
        open={!!picker}
        onClose={() => setPicker(null)}
        title="Pick a grade"
        description={picker ? `${semesters[picker.sem]?.courses[picker.course]?.code || `Course ${picker.course + 1}`} · ${scale}.0 scale` : undefined}
        options={gradeOptions}
        value={picker ? (semesters[picker.sem]?.courses[picker.course]?.grade ?? null) : null}
        onPick={(g) => picker && patchCourse(picker.sem, picker.course, { grade: g as Grade })}
      />
    </div>
  );
}
