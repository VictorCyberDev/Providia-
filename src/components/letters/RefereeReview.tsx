"use client";
import { useEffect, useRef, useState } from "react";
import { Check, FileDown, Link2Off, MessageSquareText, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { TextArea } from "@/components/ui/Field";
import { Skeleton, StateView } from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { Wordmark } from "@/components/ui/Logo";
import { Cue } from "@/components/workspace/ui";
import type { LetterDetails } from "@/lib/store";
import { LetterDocument } from "./LetterDocument";

interface Review {
  studentName: string;
  refereeName: string;
  details: LetterDetails | null;
  date: number;
  text: string;
  status: "opened" | "changes" | "signed";
  note: string | null;
  signedAt: number | null;
}

type Load = { kind: "loading" } | { kind: "gone"; reason: string } | { kind: "ready"; r: Review };

export function RefereeReview({ token }: { token: string }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<null | "save" | "changes" | "sign">(null);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved">("idle");
  const saveT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let off = false;
    void fetch(`/api/r/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        const b = (await res.json().catch(() => ({}))) as Review & { reason?: string };
        if (off) return;
        if (!res.ok) return setLoad({ kind: "gone", reason: b.reason ?? "not-found" });
        setText(b.text);
        setLoad({ kind: "ready", r: b });
      })
      .catch(() => !off && setLoad({ kind: "gone", reason: "offline" }));
    return () => {
      off = true;
      if (saveT.current) clearTimeout(saveT.current);
    };
  }, [token]);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text, load.kind]);

  const post = async (action: "save" | "changes" | "sign", body: Record<string, unknown>) => {
    const res = await fetch(`/api/r/${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, text, ...body }) }).catch(() => null);
    const b = (await res?.json().catch(() => ({}))) as { status?: Review["status"]; reason?: string } | undefined;
    return { ok: !!res?.ok, status: b?.status, reason: b?.reason };
  };

  const onEdit = (v: string) => {
    setText(v);
    setSaved("saving");
    if (saveT.current) clearTimeout(saveT.current);
    saveT.current = setTimeout(async () => {
      const r = await post("save", {});
      setSaved(r.ok ? "saved" : "idle");
    }, 1200);
  };

  const exportPdf = () => {
    document.body.classList.add("pv-print-letter");
    const done = () => {
      document.body.classList.remove("pv-print-letter");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000);
  };

  const act = async (action: "changes" | "sign") => {
    if (saveT.current) clearTimeout(saveT.current);
    setBusy(action);
    const r = await post(action, action === "sign" ? { confirm: true, note } : { note });
    setBusy(null);
    if (!r.ok || load.kind !== "ready") {
      toast(r.reason === "note-needed" ? "Write what you’d like changed." : "Couldn’t send that. Check your connection and try again.", { tone: "error" });
      return;
    }
    setLoad({ kind: "ready", r: { ...load.r, text, status: r.status ?? load.r.status, note } });
    setAsking(false);
    toast(action === "sign" ? "Approved. You can download the PDF now." : `Sent to ${load.r.studentName.split(" ")[0] || "the student"}.`);
  };

  return (
    <div className="min-h-[100dvh] bg-bg">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-4 py-4">
        <Wordmark />
        <span className="flex items-center gap-1.5 text-[13px] text-ink-3">
          <ShieldCheck aria-hidden className="size-4" /> Private link
        </span>
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-16">
        {load.kind === "loading" && (
          <div className="flex flex-col gap-3" aria-busy>
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-[420px] w-full" />
          </div>
        )}
        {load.kind === "gone" && (
          <StateView
            icon={<Link2Off />}
            title={load.reason === "revoked" ? "The student turned this link off" : load.reason === "expired" ? "This link has expired" : load.reason === "offline" ? "Couldn’t load the letter" : "This link doesn’t work"}
            body={load.reason === "offline" ? "Check your connection and try again." : "Ask the student to send you a new link from Providia."}
          />
        )}
        {load.kind === "ready" && (
          <ReadyView
            r={load.r}
            text={text}
            area={area}
            onEdit={onEdit}
            saved={saved}
            note={note}
            setNote={setNote}
            asking={asking}
            setAsking={setAsking}
            confirm={confirm}
            setConfirm={setConfirm}
            busy={busy}
            act={act}
            exportPdf={exportPdf}
          />
        )}
      </main>
    </div>
  );
}

function ReadyView({ r, text, area, onEdit, saved, note, setNote, asking, setAsking, confirm, setConfirm, busy, act, exportPdf }: {
  r: Review;
  text: string;
  area: React.RefObject<HTMLTextAreaElement | null>;
  onEdit: (v: string) => void;
  saved: "idle" | "saving" | "saved";
  note: string;
  setNote: (v: string) => void;
  asking: boolean;
  setAsking: (v: boolean) => void;
  confirm: boolean;
  setConfirm: (v: boolean) => void;
  busy: null | "save" | "changes" | "sign";
  act: (a: "changes" | "sign") => void;
  exportPdf: () => void;
}) {
  const signed = r.status === "signed";
  const first = r.studentName.split(" ")[0] || "The student";
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[26px] font-bold leading-8 tracking-tight text-ink">{signed ? "You approved this letter" : `Review ${first}’s letter`}</h1>
        <p className="mt-1 text-[15px] leading-[22px] text-ink-3">
          {signed
            ? "Download it as a PDF to sign and send. If you print on your own letterhead paper, choose that in the student’s copy."
            : `${r.studentName || "The student"} drafted this for you${r.refereeName ? `, ${r.refereeName}` : ""}. Edit anything: it’s your letter, so it should say what you believe.`}
        </p>
      </div>

      {r.status === "changes" && (
        <Cue tone="warning" icon={<MessageSquareText aria-hidden />}>
          You asked for changes. {first} can see your note and will send an updated draft.
        </Cue>
      )}
      {signed && (
        <Badge tone="accent" icon={<Check aria-hidden />}>
          Approved
        </Badge>
      )}

      <div className="pv-paper overflow-hidden rounded-lg shadow-1 focus-within:shadow-[0_0_0_2px_var(--pv-accent)]">
        <LetterDocument details={r.details ?? undefined} studentName={r.studentName} date={r.date} className="px-[18px] pb-[18px] pt-5 sm:px-8 sm:pb-8">
          <label htmlFor="pv-ref-letter" className="sr-only">
            Letter text
          </label>
          <textarea
            id="pv-ref-letter"
            ref={area}
            value={text}
            readOnly={signed}
            onChange={(e) => onEdit(e.target.value)}
            className="block min-h-[240px] w-full resize-none bg-transparent text-[17px] leading-[27px] text-ink focus-visible:outline-none"
          />
        </LetterDocument>
      </div>
      {!signed && (
        <p className="-mt-2 px-1 text-[13px] leading-5 text-ink-3" aria-live="polite">
          {saved === "saving" ? "Saving…" : saved === "saved" ? "Your edits are saved." : "Fill in the [bracketed] parts with your own words."}
        </p>
      )}

      {signed ? (
        <Button block icon={<FileDown />} onClick={exportPdf}>
          Download PDF
        </Button>
      ) : asking ? (
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 shadow-1">
          <TextArea label={`What should ${first} change?`} value={note} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="e.g. Please add the dates of the research project and your final grade." />
          <div className="flex gap-2.5">
            <Button variant="secondary" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button className="flex-1" loading={busy === "changes"} disabled={!note.trim()} onClick={() => act("changes")}>
              Send to {first}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 shadow-1">
          <label className="flex items-start gap-3 text-[15px] leading-[22px] text-ink">
            <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-1 size-5 shrink-0 accent-[var(--pv-accent)]" />
            I’ve read this letter and it reflects my own view of {first}.
          </label>
          <Button block loading={busy === "sign"} disabled={!confirm || text.trim().length < 40} onClick={() => act("sign")}>
            Approve letter
          </Button>
          <div className="flex gap-2.5">
            <Button variant="secondary" className="flex-1" icon={<MessageSquareText />} onClick={() => setAsking(true)}>
              Ask for changes
            </Button>
            <Button variant="secondary" className="flex-1" icon={<FileDown />} onClick={exportPdf}>
              PDF
            </Button>
          </div>
        </div>
      )}

      <Cue tone="neutral" icon={<ShieldCheck aria-hidden />}>
        Only people with this link can see the letter. Approving tells {first} it’s ready; it doesn’t sign anything for you.
      </Cue>

      <div id="pv-letter-print" className="hidden print:block">
        <LetterDocument details={r.details ?? undefined} studentName={r.studentName} date={r.date} className="text-[12pt]">
          <div className="whitespace-pre-wrap leading-relaxed">{text}</div>
        </LetterDocument>
      </div>
    </div>
  );
}
