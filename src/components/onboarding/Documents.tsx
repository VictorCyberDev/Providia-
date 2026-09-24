"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Camera, CheckCircle2, FileText, Image as ImageIcon, Loader2, Lock, Plus, ScanLine, ShieldCheck, Trash2 } from "lucide-react";
import { AuthPage, CheckRow, DemoHint } from "@/components/auth/AuthPage";
import { simulateGuardianApproval } from "@/components/auth/screens/Guardian";
import { GradePickerSheet } from "@/components/cgpa/GradePicker";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { docLabel } from "@/data";
import type { PlanStep } from "@/data/matrix";
import { cn } from "@/lib/cn";
import { DEMO_MODE } from "@/lib/config";
import { haptic } from "@/lib/haptics";
import { actions, setState, uid, useStore, type State } from "@/lib/store";
import { services } from "@/services";
import { compressImage, defaultManualSubjects, kb, simulatedRead, type ReadGrade } from "./helpers";

export interface Frame {
  back: () => void;
  progress: number;
  later: ReactNode;
}

const selDocs = (s: State) => s.consents.documents.on;
const selMinorLocked = (s: State) => s.profile.isAdult === false && s.profile.guardian?.status !== "approved";

/** "Encrypted. Only you can see this. Delete anytime." */
export function PrivacyFootnote({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-center gap-2 text-[13px] leading-[18px] text-ink-3", className)}>
      <Lock aria-hidden className="size-3.5 shrink-0" strokeWidth={1.9} /> Encrypted. Only you can see this. Delete anytime.
    </p>
  );
}

/** 5.4 / 5.8 — the consent card shown once, before the first upload: 5 rows and ONE unticked checkbox (n15). */
export function ConsentCard({ what, invalid }: { what: string; invalid?: boolean }) {
  const on = useStore(selDocs);
  const id = useId();
  return (
    <section aria-labelledby={`${id}-h`} className={cn("flex flex-col gap-4 rounded-lg bg-surface p-4 shadow-1 md:shadow-[inset_0_0_0_1px_var(--pv-line)]", invalid && "ring-2 ring-danger")}>
      <h2 id={`${id}-h`} className="flex items-center gap-2 text-[15px] font-[650] text-ink">
        <ShieldCheck aria-hidden className="size-[18px] text-accent" strokeWidth={1.9} /> Before you add documents
      </h2>
      <dl className="grid grid-cols-[92px_1fr] gap-x-3 gap-y-2 text-sm leading-[19px]">
        <dt className="font-[560] text-ink-3">What</dt>
        <dd className="text-ink">{what}</dd>
        <dt className="font-[560] text-ink-3">Why</dt>
        <dd className="text-ink">To check scholarship requirements and attach it when you apply</dd>
        <dt className="font-[560] text-ink-3">Where</dt>
        <dd className="text-ink">Encrypted in your Vault, stored in [REGION]</dd>
        <dt className="font-[560] text-ink-3">Who sees it</dt>
        <dd className="text-ink">Only you. Shared only when you attach it to an application</dd>
        <dt className="font-[560] text-ink-3">How long</dt>
        <dd className="text-ink">Until you delete it, or 30 days after you close your account</dd>
      </dl>
      <CheckRow
        id={`${id}-agree`}
        checked={on}
        invalid={invalid && !on}
        onChange={(v) => {
          actions.setAccountConsent("documents", v, "consent-card");
          if (v) actions.logConsent({ layer: "account", key: "documents", action: "agreed", version: "v1.0", variant: "consent-card" });
        }}
        hint="You can withdraw this and delete them anytime in Me › Privacy."
      >
        I agree to Providia storing my documents and results for this purpose
      </CheckRow>
    </section>
  );
}

/** Scan / Gallery / PDF → file input (capture on Scan). Compresses images, stores the file and a Vault record. */
export function UploadButtons({ docType, onStored, disabled, onBlocked }: { docType: string; onStored: (r: { url: string | null; name: string; pdf: boolean }) => void; disabled?: boolean; onBlocked: () => void }) {
  const scan = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const pdf = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function handle(file: File | undefined) {
    if (!file) return;
    if (file.size > 20_000_000) {
      toast("That file is over 20 MB. Try a photo instead, or a smaller PDF.", { tone: "error" });
      return;
    }
    setBusy("Preparing on your device…");
    const { blob, compressed } = await compressImage(file);
    const id = uid("doc");
    try {
      await services.storage.put(id, blob);
    } catch {
      setBusy(null);
      toast("We couldn’t save that on this device. Check your storage and try again.", { tone: "error" });
      return;
    }
    setState((s) => ({
      ...s,
      vault: [
        {
          id,
          name: file.name || `${docLabel(docType)}.${blob.type.includes("pdf") ? "pdf" : "jpg"}`,
          type: docType,
          size: blob.size,
          mime: blob.type || file.type,
          addedAt: Date.now(),
          note: compressed ? `Compressed on your device (${kb(file.size)} → ${kb(blob.size)})` : undefined,
          usedIn: [],
        },
        ...s.vault,
      ],
    }));
    setBusy(null);
    haptic("success");
    const isPdf = (blob.type || file.type).includes("pdf");
    onStored({ url: isPdf ? null : URL.createObjectURL(blob), name: file.name, pdf: isPdf });
  }

  const btn = (label: string, icon: ReactNode, ref: React.RefObject<HTMLInputElement | null>, testid: string) => (
    <button
      type="button"
      onClick={() => (disabled ? onBlocked() : ref.current?.click())}
      aria-disabled={disabled || undefined}
      className={cn(
        "flex h-20 flex-col items-center justify-center gap-2 rounded-[18px] bg-surface-2 text-sm font-semibold text-ink transition-[transform,opacity] active:scale-[0.97] [&_svg]:size-6 [&_svg]:stroke-[1.7]",
        disabled && "opacity-55",
      )}
      data-testid={testid}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2.5">
        {btn("Scan", <Camera aria-hidden />, scan, "upload-scan")}
        {btn("Gallery", <ImageIcon aria-hidden />, gallery, "upload-gallery")}
        {btn("PDF", <FileText aria-hidden />, pdf, "upload-pdf")}
      </div>
      <input ref={scan} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void handle(e.target.files?.[0])} aria-label="Scan with camera" />
      <input ref={gallery} type="file" accept="image/*,application/pdf" hidden onChange={(e) => void handle(e.target.files?.[0])} aria-label="Choose from gallery" data-testid="file-input" />
      <input ref={pdf} type="file" accept="application/pdf" hidden onChange={(e) => void handle(e.target.files?.[0])} aria-label="Choose a PDF" />
      {busy && (
        <p role="status" className="flex items-center gap-2 text-[13px] text-ink-3">
          <Loader2 aria-hidden className="size-4 animate-spin text-accent" /> {busy}
        </p>
      )}
    </div>
  );
}

/** Under-18 and not yet approved: uploads stay locked (n17). */
export function MinorLock() {
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-surface-2 p-4">
      <p className="flex items-start gap-2.5 text-[15px] leading-[21px] text-ink-2">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} />
        Document uploads unlock once your parent or guardian approves your account. You can type your grades now instead.
      </p>
      {DEMO_MODE && (
        <DemoHint>
          <button type="button" onClick={simulateGuardianApproval} className="font-semibold underline underline-offset-2" data-testid="simulate-guardian">
            Demo: simulate guardian approval
          </button>
        </DemoHint>
      )}
    </div>
  );
}

/* ---------- Grades step: add → scan → confirm, or manual ---------- */

export function GradesStep({ step, frame, onSave, onFinishLater, countryName }: { step: PlanStep; frame: Frame; onSave: (grades: ReadGrade[]) => void; onFinishLater: () => void; countryName: string }) {
  const [sub, setSub] = useState<"add" | "scan" | "confirm" | "manual">("add");
  const [preview, setPreview] = useState<{ url: string | null; pdf: boolean } | null>(null);
  const [rows, setRows] = useState<ReadGrade[]>([]);
  const [pick, setPick] = useState<number | null>(null);
  const [nudge, setNudge] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const consent = useStore(selDocs);
  const locked = useStore(selMinorLocked);
  const scale = step.gradeScale ?? ["A", "B", "C", "D", "E", "F"];
  const docName = step.doc ? docLabel(step.doc).replace(" / NECO", "") : step.title;

  useEffect(() => () => void (preview?.url && URL.revokeObjectURL(preview.url)), [preview]);

  const picker = (
    <GradePickerSheet
      open={pick !== null}
      onClose={() => setPick(null)}
      title={pick !== null ? rows[pick]?.subject || "Pick a grade" : "Pick a grade"}
      description="Tap the grade on your result."
      options={scale.map((g) => ({ value: g }))}
      value={pick !== null ? rows[pick]?.grade || null : null}
      onPick={(g) => pick !== null && setRows((r) => r.map((x, i) => (i === pick ? { ...x, grade: g, unsure: false } : x)))}
    />
  );

  if (sub === "scan" && preview)
    return (
      <AuthPage
        back={() => setSub("add")}
        progress={frame.progress}
        topRight={frame.later}
        title="Edges found"
        subtitle={`Looks clear. We read ${rows.length} subjects.`}
        footer={
          <div className="grid grid-cols-[1fr_1.6fr] gap-3">
            <Button variant="secondary" onClick={() => setSub("add")}>
              Adjust
            </Button>
            <Button onClick={() => setSub("confirm")} data-testid="use-scan">
              Use this scan
            </Button>
          </div>
        }
      >
        <div className="relative overflow-hidden rounded-lg bg-[#0B0F0D] p-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
          {preview.url && <img src={preview.url} alt="Your scanned result" className="mx-auto max-h-64 w-auto rounded-sm object-contain opacity-90" />}
          <span aria-hidden className="pointer-events-none absolute inset-4 rounded-sm border-2 border-accent/80" />
          <span className="absolute left-6 top-6 inline-flex h-7 items-center gap-1.5 rounded-full bg-accent px-3 text-[12px] font-semibold text-accent-ink">
            <ScanLine aria-hidden className="size-3.5" /> Edges found
          </span>
        </div>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-surface p-4 shadow-1">
          {rows.map((r) => (
            <li key={r.subject} className="flex justify-between text-[15px]">
              <span className="text-ink-2">{r.subject}</span>
              <span className="tabular font-semibold text-ink">{r.grade}</span>
            </li>
          ))}
        </ul>
        <p className="text-[13px] text-ink-3">Simulated read — the demo build doesn’t run text recognition on your file.</p>
        <PrivacyFootnote />
        {picker}
      </AuthPage>
    );

  if (sub === "confirm" || sub === "manual") {
    const manual = sub === "manual";
    const unsure = rows.findIndex((r) => r.unsure);
    const filled = rows.filter((r) => r.subject.trim() && r.grade);
    return (
      <AuthPage
        back={() => setSub(manual ? "add" : preview?.url ? "scan" : "add")}
        progress={frame.progress}
        topRight={frame.later}
        title={manual ? `Enter your ${docName} grades` : "Check your grades"}
        subtitle={manual ? "Tap each grade to pick it. No typing needed." : `We read these from your ${preview?.pdf ? "PDF" : "scan"}. Tap any grade to fix it.`}
        footer={
          <Button
            block
            onClick={() => {
              if (unsure >= 0) {
                setNudge(true);
                setPick(unsure);
                haptic("warning");
                return;
              }
              if (!filled.length) {
                toast("Pick at least one grade, or tap Later.", { tone: "info" });
                return;
              }
              onSave(filled);
            }}
            data-testid="grades-confirm"
          >
            {manual ? "Save grades" : "Looks right"}
          </Button>
        }
      >
        <ul className="overflow-hidden rounded-lg bg-surface shadow-1 [&>li+li]:hairline-t">
          {rows.map((r, i) => (
            <li key={i} className="flex items-center gap-3 px-4 py-2.5">
              {manual && !r.subject && i >= 0 ? (
                <input
                  aria-label={`Subject ${i + 1}`}
                  placeholder="Subject"
                  value={r.subject}
                  onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, subject: e.target.value } : y)))}
                  className="h-11 min-w-0 flex-1 rounded-[10px] bg-bg px-3 text-base text-ink placeholder:text-ink-3"
                />
              ) : manual && r.subject && !defaultManualSubjects(step).some((d) => d.subject === r.subject) ? (
                <input
                  aria-label={`Subject ${i + 1}`}
                  value={r.subject}
                  onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, subject: e.target.value } : y)))}
                  className="h-11 min-w-0 flex-1 rounded-[10px] bg-bg px-3 text-base text-ink"
                />
              ) : (
                <span className="flex-1 text-base text-ink">{r.subject}</span>
              )}
              <button
                type="button"
                onClick={() => setPick(i)}
                aria-label={`${r.subject || `Subject ${i + 1}`} grade: ${r.grade ? r.grade : "not set"}${r.unsure ? ", hard to read, please confirm" : ""}. Change`}
                className={cn(
                  "tabular h-11 min-w-16 rounded-[10px] px-3 text-base font-[650] transition-transform active:scale-[0.96]",
                  r.unsure ? "bg-warning-soft text-warning ring-1 ring-warning/40" : r.grade ? "bg-surface-2 text-ink" : "bg-surface-2 text-ink-3",
                )}
                data-testid={r.unsure ? "grade-unsure" : "grade-pick"}
              >
                {r.grade ? `${r.grade}${r.unsure ? "?" : ""}` : "Pick"}
              </button>
              {manual && (
                <button type="button" aria-label={`Remove ${r.subject || `subject ${i + 1}`}`} onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="grid size-9 place-items-center rounded-full text-ink-3 hover:bg-surface-2">
                  <Trash2 aria-hidden className="size-4" strokeWidth={1.8} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {manual && (
          <Button variant="text" size="md" icon={<Plus strokeWidth={2} />} onClick={() => setRows((x) => [...x, { subject: "", grade: "" }])} className="self-start">
            Add subject
          </Button>
        )}
        {unsure >= 0 && (
          <p role={nudge ? "alert" : undefined} className={cn("flex items-start gap-2 rounded-md bg-warning-soft px-4 py-3 text-[15px] leading-[21px] text-warning", nudge && "font-semibold")}>
            {rows[unsure]?.subject} was hard to read. Please confirm it.
          </p>
        )}
        {!manual && unsure < 0 && (
          <p className="flex items-center gap-2 text-[15px] text-accent-soft-ink">
            <CheckCircle2 aria-hidden className="size-4" /> All grades checked.
          </p>
        )}
        <PrivacyFootnote />
        {picker}
      </AuthPage>
    );
  }

  // 5.4 / 5.8 — add
  return (
    <AuthPage
      back={frame.back}
      progress={frame.progress}
      topRight={frame.later}
      title={step.question}
      subtitle={step.help.replace("Scholarships in Nigeria", `Scholarships in ${countryName}`)}
      footer={
        <>
          <Button
            variant="secondary"
            block
            onClick={() => {
              setRows(defaultManualSubjects(step));
              setSub("manual");
            }}
            data-testid="grades-manual"
          >
            No copy? Enter grades manually
          </Button>
          <Button variant="text" block onClick={onFinishLater}>
            You can finish this later
          </Button>
        </>
      }
    >
      {locked ? (
        <MinorLock />
      ) : (
        <>
          {!consent || blocked ? (
            <ConsentCard what={`Your ${docName} (photo or PDF) and the grades on it`} invalid={blocked && !consent} />
          ) : (
            <p className="flex items-center gap-2 rounded-md bg-accent-soft px-4 py-3 text-[13px] leading-[18px] text-accent-soft-ink">
              <ShieldCheck aria-hidden className="size-4 shrink-0" strokeWidth={1.9} /> You agreed to Providia storing your documents. Withdraw anytime in Me › Privacy.
            </p>
          )}
          {blocked && !consent && (
            <p role="alert" className="-mt-2 text-[15px] leading-[21px] text-danger">
              Tick the box above to add documents. Or enter your grades manually below.
            </p>
          )}
          <UploadButtons
            docType={step.doc ?? step.id}
            disabled={!consent}
            onBlocked={() => {
              setBlocked(true);
              haptic("warning");
            }}
            onStored={(r) => {
              setPreview({ url: r.url, pdf: r.pdf });
              setRows(simulatedRead(step));
              setSub(r.pdf ? "confirm" : "scan");
            }}
          />
        </>
      )}
      <PrivacyFootnote />
      {step.verify && <p className="text-[13px] leading-[18px] text-ink-3">Requirements vary by scholarship. Check the official page for each one.</p>}
    </AuthPage>
  );
}

/** Optional upload step (e.g. Student ID, transcript). */
export function UploadStep({ step, frame, onNext }: { step: PlanStep; frame: Frame; onNext: () => void }) {
  const consent = useStore(selDocs);
  const locked = useStore(selMinorLocked);
  const [blocked, setBlocked] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const docName = step.doc ? docLabel(step.doc) : step.title;
  return (
    <AuthPage
      back={frame.back}
      progress={frame.progress}
      topRight={frame.later}
      title={step.question}
      subtitle={step.help}
      footer={
        <Button block variant={done ? "primary" : "secondary"} onClick={onNext} data-testid="upload-next">
          {done ? "Continue" : "Skip for now"}
        </Button>
      }
    >
      {locked ? (
        <MinorLock />
      ) : done ? (
        <p role="status" className="flex items-center gap-2.5 rounded-md bg-accent-soft px-4 py-3.5 text-[15px] text-accent-soft-ink">
          <CheckCircle2 aria-hidden className="size-5 shrink-0" /> Saved to your Vault: {done}
        </p>
      ) : (
        <>
          {!consent || blocked ? <ConsentCard what={`Your ${docName} (photo or PDF)`} invalid={blocked && !consent} /> : null}
          <UploadButtons docType={step.doc ?? step.id} disabled={!consent} onBlocked={() => setBlocked(true)} onStored={(r) => setDone(r.name || docName)} />
        </>
      )}
      <PrivacyFootnote />
    </AuthPage>
  );
}
