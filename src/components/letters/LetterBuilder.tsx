"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronRight, Copy, Link2, Link2Off, Mail, FileDown, FileQuestion, GraduationCap, History, Landmark, MessageSquareText, PenLine, Share2, Sparkles, Users, Briefcase } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { TextArea, TextField } from "@/components/ui/Field";
import { Sheet } from "@/components/ui/Sheet";
import { Skeleton, StateView } from "@/components/ui/States";
import { Switch } from "@/components/ui/Switch";
import { toast } from "@/components/ui/Toast";
import { VoiceButton, appendSpoken } from "@/components/ui/VoiceButton";
import { aiAssist } from "@/lib/aiAssist";
import { AI_ON } from "@/lib/config";
import { AiLabel, Cue, PillChip, SubHeader } from "@/components/workspace/ui";
import { fmtIsoDay, oppFor, whenLabel } from "@/components/workspace/model";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { actions, useHydrated, useStore, type LetterDraft, type State } from "@/lib/store";
import { services } from "@/services";
import { LetterUpsell } from "./LetterUpsell";
import { createLetter, FREE_LETTERS_PER_MONTH, lettersThisMonth, letterQuestions, normalizeAnswers, refereeShort, TEMPLATES, updateLetter, type Template } from "./model";
import { RefereeHelpers } from "./RefereeHelpers";
import { DetailsStep, LetterDocument, LetterheadCue } from "./LetterDocument";
import { createShare, fetchShare, revokeShare, shareLinksOn, type RemoteShare } from "@/lib/letterShare";
import { track } from "@/lib/analytics";

const selLetters = (s: State) => s.letters;
const selApps = (s: State) => s.applications;
const selTier = (s: State) => s.plan.tier;
const selUser = (s: State) => s.user;

export function LetterBuilder({ id, appId }: { id: string; appId: string | null }) {
  const hydrated = useHydrated();
  const router = useRouter();
  const letters = useStore(selLetters);
  const apps = useStore(selApps);
  const tier = useStore(selTier);
  const user = useStore(selUser);
  const letter = letters.find((l) => l.id === id);
  const linkedAppId = letter?.appId ?? appId ?? apps.find((a) => letter && a.letterIds.includes(letter.id))?.id ?? null;
  const app = linkedAppId ? apps.find((a) => a.id === linkedAppId) : undefined;
  const opp = useMemo(() => (app ? oppFor(app.oppId) : null), [app]);
  const back = app ? `/app/applications/${app.id}` : "/app/letters";
  const created = useRef(false);
  // Plus: no monthly limit. Free: FREE_LETTERS_PER_MONTH new letters a month (existing letters always open).
  const usedThisMonth = lettersThisMonth(letters);
  const canCreate = tier === "plus" || usedThisMonth < FREE_LETTERS_PER_MONTH;

  // "new": create once (if allowed), then move to the real URL.
  useEffect(() => {
    if (!hydrated || id !== "new" || !canCreate || created.current) return;
    created.current = true;
    const nid = createLetter(appId);
    track("letter_start");
    router.replace(`/app/letters/${nid}${appId ? `?app=${appId}` : ""}`);
  }, [hydrated, id, canCreate, appId, router]);

  const helperInput = useMemo(
    () => ({
      programme: opp?.title ?? "",
      deadline: opp?.deadline ? fmtIsoDay(opp.deadline) : "",
      referee: letter ? refereeShort(letter) : "",
      name: user?.fullName ?? "",
    }),
    [opp, letter, user],
  );

  if (!hydrated || (id === "new" && canCreate))
    return (
      <div className="mx-auto max-w-xl space-y-4" aria-busy="true" aria-label="Loading letter">
        <Skeleton className="h-[60px] w-full rounded-none lg:rounded-md" />
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );

  if (id === "new" && !canCreate) return <LetterUpsell back={back} helperInput={helperInput} hasDraft={false} limitReached />;

  if (!letter)
    return (
      <div className="mx-auto max-w-xl">
        <SubHeader title="Recommendation letter" back="/app/letters" />
        <StateView icon={<FileQuestion />} title="We couldn’t find this letter" body="It may have been removed." action={<Button href="/app/letters/new">Start a new letter</Button>} />
      </div>
    );

  const stage = letter.stage ?? (letter.text ? "draft" : "template");
  if (stage === "template") return <TemplateStep letter={letter} back={back} />;
  if (stage === "details") return <DetailsStep letter={letter} opp={opp} back={back} />;
  if (stage === "questions") return <QuestionsStep key={letter.step ?? 0} letter={letter} programme={opp?.title} />;
  return <DraftStep letter={letter} back={back} programme={opp?.title ?? ""} studentName={user?.fullName ?? "the student"} helperInput={helperInput} />;
}

/* ---------------- 10B.1 · Pick a template ---------------- */

const TEMPLATE_ICON: Record<Template, typeof GraduationCap> = { academic: GraduationCap, leadership: Users, employer: Briefcase };

function TemplateStep({ letter, back }: { letter: LetterDraft; back: string }) {
  const [t, setT] = useState<Template>(letter.template);
  return (
    <div className="mx-auto max-w-xl">
      <SubHeader title="Recommendation letter" back={back} />
      <div className="flex flex-col gap-5">
        <div>
          <h2 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink">Help your referee help you</h2>
          <p className="mt-2 text-[16px] leading-[23px] text-ink-3">Build a draft your lecturer can edit and sign. It saves them time, and you get a stronger letter.</p>
        </div>
        <div role="radiogroup" aria-label="Letter template" className="flex flex-col gap-3">
          {TEMPLATES.map((x) => {
            const Icon = TEMPLATE_ICON[x.id];
            const on = t === x.id;
            return (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => (haptic("select"), setT(x.id))}
                className={cn(
                  "flex items-center gap-3.5 rounded-lg bg-surface p-4 text-left shadow-1 transition-[box-shadow,transform] active:scale-[0.98]",
                  on && "shadow-[inset_0_0_0_2px_var(--pv-accent)]",
                )}
              >
                <span className={cn("grid size-11 shrink-0 place-items-center rounded-[14px]", on ? "bg-accent-soft text-accent-soft-ink" : "bg-surface-2 text-ink-2")}>
                  <Icon aria-hidden className="size-[22px]" strokeWidth={1.8} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-[650] text-ink">{x.title}</span>
                  <span className="block text-[13px] leading-[18px] text-ink-3">{x.sub}</span>
                </span>
                <span aria-hidden className={cn("grid size-6 place-items-center rounded-full", on ? "bg-accent text-accent-ink" : "shadow-[inset_0_0_0_1.5px_var(--pv-line-strong)]")}>
                  {on && <Check className="size-3.5" strokeWidth={2.6} />}
                </span>
              </button>
            );
          })}
        </div>
        <Cue tone="neutral" icon={<PenLine aria-hidden />}>
          Your referee reviews, edits and signs it. The letter is theirs; we just make it easier to write.
        </Cue>
        <Button block onClick={() => updateLetter(letter.id, (l) => ({ ...l, template: t, stage: "details" }))}>
          Continue
        </Button>
      </div>
    </div>
  );
}

/* ---------------- 10B.2 · One guided question at a time: voice, tidy, and a smart follow-up ---------------- */

/** Steps where one follow-up question usually makes the letter much stronger. */
const FOLLOW_UP_STEPS = new Set([2, 3, 5]);
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

function QuestionsStep({ letter, programme }: { letter: LetterDraft; programme?: string }) {
  const qs = letterQuestions(letter.template, programme);
  const answers = normalizeAnswers(letter);
  const step = Math.min(letter.step ?? 0, 5);
  const q = qs[step]!;
  const [value, setValue] = useState(answers[step] || (step === 1 ? (letter.details?.recipient || programme || "") : ""));
  const [email, setEmail] = useState(letter.refereeEmail);
  const [interim, setInterim] = useState("");
  const [tidy, setTidy] = useState<string | null>(null);
  const [busy, setBusy] = useState<"tidy" | "check" | null>(null);
  const [followup, setFollowup] = useState<string | null>(null);
  const [extra, setExtra] = useState("");
  const [extraInterim, setExtraInterim] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const reused = step >= 2 && Boolean(answers[step]) && !letter.text;
  const remaining = qs.slice(step + 1, step + 4).map((x) => x.short);

  const go = (dir: 1 | -1, finalValue = value) => {
    const next = [...answers];
    next[step] = finalValue.trim();
    updateLetter(letter.id, (l) => ({
      ...l,
      answers: next,
      refereeName: step === 0 ? finalValue.trim() : l.refereeName,
      refereeEmail: step === 0 ? email.trim() : l.refereeEmail,
      step: dir === 1 ? step + 1 : Math.max(0, step - 1),
      stage: dir === 1 && step === 5 ? "draft" : dir === -1 && step === 0 ? "details" : "questions",
    }));
  };

  const next = async () => {
    // One follow-up for the answers that matter most, only if the AI thinks a detail is missing.
    if (AI_ON && FOLLOW_UP_STEPS.has(step) && !followup && words(value) >= 4 && words(value) < 120) {
      setBusy("check");
      const r = await aiAssist("followup", { question: q.q, answer: value, context: "letter" });
      setBusy(null);
      if (r?.followup) {
        setFollowup(r.followup);
        return;
      }
    }
    go(1);
  };

  const tidyUp = async () => {
    setBusy("tidy");
    const r = await aiAssist("tidy", { question: q.q, answer: value, context: "letter" });
    setBusy(null);
    if (r?.text) setTidy(r.text);
    else toast("Couldn’t tidy it right now. Your answer is fine as it is.", { tone: "info" });
  };

  const canNext = step === 4 || value.trim().length > 1;

  return (
    <div className="mx-auto max-w-xl">
      <SubHeader
        title="Recommendation letter"
        subtitle={<span className="tabular">{step + 1} of 6</span>}
        right={
          <Button variant="text" size="sm" onClick={() => go(-1)}>
            Previous
          </Button>
        }
        back={`/app/letters`}
      />
      <div className="mb-6 flex gap-1.5" aria-hidden>
        {qs.map((_, i) => (
          <span key={i} className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-accent" : "bg-surface-3")} />
        ))}
      </div>
      <form
        key={step}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (followup) {
            go(1, extra.trim() ? `${value.trim()}\n${extra.trim()}` : value);
            return;
          }
          if (canNext && !busy) void next();
        }}
      >
        <h2 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink">{q.q}</h2>
        {step === 0 ? (
          <>
            <TextField label={q.q} hideLabel value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. Dr. Okeke" hint={q.helper} autoFocus className="text-[17px]" />
            <TextField label="Their email (optional)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@university.edu" hint="Used for your request email, and if you choose, to email them a review link." />
          </>
        ) : (
          <div className="flex flex-col gap-1.5">
            <div className="relative">
              <TextArea
                ref={inputRef}
                label={q.q}
                hideLabel
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setTidy(null);
                }}
                placeholder="Type, or tap the mic and talk it through. Rough is fine."
                autoFocus
                className="min-h-40 pr-14 text-[17px]"
              />
              <div className="absolute bottom-2.5 right-2.5">
                <VoiceButton
                  label="Speak your answer"
                  onText={(t) => {
                    setValue((v) => appendSpoken(v, t));
                    setTidy(null);
                  }}
                  onInterim={setInterim}
                />
              </div>
            </div>
            {interim ? <p className="text-[14px] italic text-ink-3" aria-live="polite">{interim}…</p> : <p className="text-[13px] leading-[18px] text-ink-3">{q.helper}</p>}
          </div>
        )}

        {!followup && (
          <div className="flex flex-wrap gap-2" aria-label="Suggestions">
            {q.chips.map((c) => (
              <PillChip
                key={c}
                onClick={() => {
                  setValue((v) => (step === 0 ? `${c} ${v.replace(/^(Dr\.|Prof\.|Mrs\.|Mr\.)\s*/, "")}` : v ? `${v} ${c}` : step === 1 ? c : `${c}: `));
                  inputRef.current?.focus();
                }}
              >
                {c}
              </PillChip>
            ))}
          </div>
        )}

        {AI_ON && step >= 2 && words(value) >= 25 && !tidy && !followup && (
          <Button type="button" variant="secondary" size="md" icon={<Sparkles />} loading={busy === "tidy"} onClick={() => void tidyUp()}>
            Tidy my answer
          </Button>
        )}
        {tidy && (
          <div className="rounded-lg bg-accent-soft p-4">
            <p className="mb-1.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-accent-soft-ink">Tidied · same facts, nothing added</p>
            <p className="whitespace-pre-wrap text-[15px] leading-[23px] text-ink">{tidy}</p>
            <div className="mt-3 flex gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setValue(tidy);
                  setTidy(null);
                }}
              >
                Use this
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setTidy(null)}>
                Keep mine
              </Button>
            </div>
          </div>
        )}

        {followup && (
          <div className="flex flex-col gap-2 rounded-lg bg-surface p-4 shadow-1">
            <p className="flex items-start gap-2 text-[16px] font-[620] leading-6 text-ink">
              <Sparkles aria-hidden className="mt-1 size-4 shrink-0 text-accent-soft-ink" strokeWidth={1.8} />
              {followup}
            </p>
            <div className="relative">
              <TextArea label="Your answer to the follow-up" hideLabel value={extra} onChange={(e) => setExtra(e.target.value)} autoFocus className="min-h-24 pr-14 text-[16px]" placeholder="Optional. A number, a result or a specific moment helps most." />
              <div className="absolute bottom-2.5 right-2.5">
                <VoiceButton label="Speak your answer" onText={(t) => setExtra((v) => appendSpoken(v, t))} onInterim={setExtraInterim} />
              </div>
            </div>
            {extraInterim && <p className="text-[14px] italic text-ink-3">{extraInterim}…</p>}
            <div className="flex gap-2">
              <Button type="submit" size="md" className="flex-1">
                {extra.trim() ? "Add and continue" : "Skip"}
              </Button>
            </div>
          </div>
        )}

        {reused && !followup && <p className="text-[13px] text-ink-3">Reused from your last letter. Edit anything.</p>}
        {remaining.length > 0 && !followup && <p className="text-[14px] text-ink-3">Next: {remaining.join(", ").replace(/, ([^,]*)$/, " and $1")}.</p>}
        {!followup && (
          <Button type="submit" block disabled={!canNext} loading={busy === "check"}>
            {step === 5 ? "Write the draft" : step === 4 && !value.trim() ? "Skip" : "Next"}
          </Button>
        )}
      </form>
    </div>
  );
}

/* ---------------- 10B.3 · Draft + ethics cue, 10B.4 share, 10B.5 versions ---------------- */

function DraftStep({ letter, back, programme, studentName, helperInput }: { letter: LetterDraft; back: string; programme: string; studentName: string; helperInput: Record<string, string> }) {
  const [streaming, setStreaming] = useState(false);
  const [stream, setStream] = useState("");
  const [today] = useState(() => Date.now());
  const letterDate = letter.createdAt ?? today;
  const [text, setText] = useState(letter.text);
  const [shareOpen, setShareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const sessionVersion = useRef<number | null>(null);
  const saveT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const started = useRef(false);
  const referee = refereeShort(letter);
  const versionNo = Math.max(1, letter.versions.length);

  // Stream the first draft when arriving with none.
  useEffect(() => {
    if (letter.text || started.current) return;
    started.current = true;
    const [l0, prog, name] = [letter, programme, studentName];
    const ctl = new AbortController();
    setStreaming(true);
    let out = "";
    const answers = normalizeAnswers(l0);
    void services.ai
      .letter({ letterId: l0.id, template: l0.template, studentName: name, refereeName: l0.refereeName, programme: answers[1] || prog, answers, recipient: l0.details?.recipient }, { signal: ctl.signal, onToken: (t) => ((out += t), setStream(out)) })
      .then(() => {
        if (ctl.signal.aborted) return;
        track("letter_ai_draft");
        setStreaming(false);
        setText(out);
        updateLetter(l0.id, (l) => ({ ...l, text: out, versions: [...l.versions, { at: Date.now(), by: "ai", label: "AI draft", text: out }] }));
      });
    return () => {
      ctl.abort();
      started.current = false;
    };
    // Only (re)start when the letter or its emptiness changes; the rest is read once at start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [letter.id, letter.text]);

  useEffect(() => () => {
    if (saveT.current) clearTimeout(saveT.current);
  }, []);
  // Pull back what the referee did on their link (status, edits, note).
  useEffect(() => {
    if (!letter.share?.link || letter.share.revoked || !shareLinksOn()) return;
    let off = false;
    void fetchShare(letter.id).then((r) => {
      if (!off && r.ok) applyRemoteShare(letter.id, r.share);
    });
    return () => {
      off = true;
    };
  }, [letter.id, letter.share?.link, letter.share?.revoked]);

  useEffect(() => {
    // Keep in sync when the letter is marked signed or a version is restored.
    setText(letter.text); // eslint-disable-line react-hooks/set-state-in-effect -- external version changes
  }, [letter.text]);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);

  const onEdit = (v: string) => {
    setText(v);
    if (saveT.current) clearTimeout(saveT.current);
    saveT.current = setTimeout(() => {
      updateLetter(letter.id, (l) => {
        const versions = [...l.versions];
        if (sessionVersion.current !== null && versions[sessionVersion.current]) versions[sessionVersion.current] = { ...versions[sessionVersion.current]!, at: Date.now(), text: v };
        else {
          versions.push({ at: Date.now(), by: "you", label: "Your edits", text: v });
          sessionVersion.current = versions.length - 1;
        }
        return { ...l, text: v, versions };
      });
    }, 500);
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

  const status = letter.share && !letter.share.revoked ? letter.share.status : null;

  return (
    <div className="mx-auto max-w-xl">
      <SubHeader title="Draft letter" subtitle={streaming ? "Writing…" : `Version ${versionNo} · autosaved`} back={back} />
      <div className="flex flex-col gap-4">
        {status === "signed" && (
          <div className="flex items-center gap-2">
            <Badge tone="accent" icon={<Check aria-hidden />}>
              Signed by {referee}
            </Badge>
          </div>
        )}
        {status === "changes" && (
          <Cue tone="warning" icon={<MessageSquareText aria-hidden />}>
            <b>{referee} asked for changes.</b>
            {letter.share?.note ? ` “${letter.share.note}”` : ""} Edit the draft, then send them the latest version from “Share with referee”.
          </Cue>
        )}
        {status === "opened" && <p className="px-1 text-[13px] leading-5 text-ink-3">{referee} has opened your review link.</p>}

        <div className="pv-paper overflow-hidden rounded-lg shadow-1 focus-within:shadow-[0_0_0_2px_var(--pv-accent)]">
          <div className="flex items-center justify-between gap-2 px-[18px] pt-3.5 sm:px-8">
            <AiLabel />
          </div>
          <LetterDocument details={letter.details} studentName={studentName} date={letterDate} className="px-[18px] pb-[18px] pt-5 sm:px-8 sm:pb-8">
            {streaming ? (
              <p aria-live="polite" aria-busy className="min-h-[240px] whitespace-pre-wrap text-[17px] leading-[27px] text-ink">
                {stream}
                <span aria-hidden className="ml-0.5 inline-block h-5 w-0.5 translate-y-1 animate-pulse bg-accent" />
              </p>
            ) : (
              <>
                <label htmlFor="pv-letter" className="sr-only">
                  Letter draft
                </label>
                <textarea
                  id="pv-letter"
                  ref={area}
                  value={text}
                  onChange={(e) => onEdit(e.target.value)}
                  className="block min-h-[240px] w-full resize-none bg-transparent text-[17px] leading-[27px] text-ink focus-visible:outline-none"
                />
              </>
            )}
          </LetterDocument>
        </div>
        <p className="-mt-2 px-1 text-[13px] leading-5 text-ink-3">Keep the [bracketed] parts for your referee — those are theirs to write.</p>

        <LetterheadCue details={letter.details} />

        <Cue tone="warning" icon={<AlertTriangle aria-hidden />}>
          Your referee must review and personally approve this letter. <b>Don’t sign on their behalf.</b>
        </Cue>

        <div className="flex gap-2.5">
          <Button variant="secondary" className="shrink-0 px-4" icon={<FileDown />} onClick={exportPdf} disabled={streaming}>
            Export PDF
          </Button>
          <Button className="min-w-0 flex-1" onClick={() => setShareOpen(true)} disabled={streaming}>
            Share with referee
          </Button>
        </div>

        <ul className="overflow-hidden rounded-[20px] bg-surface shadow-1">
          <RowButton
            icon={<Landmark />}
            title="Letter details"
            sub={letter.details?.recipient ? `To ${letter.details.recipient}` : "University, recipient and addresses"}
            onClick={() => updateLetter(letter.id, (l) => ({ ...l, stage: "details" }))}
          />
          <RowButton border icon={<History />} title="Version history" sub={`${letter.versions.length || 1} version${letter.versions.length === 1 ? "" : "s"} · restore any`} onClick={() => setHistoryOpen(true)} />
          <RowButton icon={<MessageSquareText />} title="Help asking your referee" sub="Request email and brag sheet" onClick={() => setHelpOpen(true)} border />
          <RowButton icon={<PenLine />} title="Edit my answers" sub="Your answers are reused in your next letter" onClick={() => updateLetter(letter.id, (l) => ({ ...l, stage: "questions", step: 0 }))} border />
        </ul>
      </div>

      <div id="pv-letter-print" className="hidden print:block">
        <LetterDocument details={letter.details} studentName={studentName} date={letterDate} className="text-[12pt]">
          <div className="whitespace-pre-wrap leading-relaxed">{text}</div>
          <p className="mt-8 font-sans text-[9pt] text-[#555]">Draft prepared with Providia for the referee to edit and sign.</p>
        </LetterDocument>
      </div>

      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} letter={letter} referee={referee} onPdf={exportPdf} studentName={studentName} date={letterDate} text={text} />
      <HistorySheet open={historyOpen} onClose={() => setHistoryOpen(false)} letter={letter} referee={referee} />
      <Sheet open={helpOpen} onClose={() => setHelpOpen(false)} title="Help asking your referee" description="Ask early — most referees need about 5 days.">
        <RefereeHelpers input={helperInput} />
      </Sheet>
    </div>
  );
}

function RowButton({ icon, title, sub, onClick, border }: { icon: React.ReactNode; title: string; sub: string; onClick: () => void; border?: boolean }) {
  return (
    <li className={border ? "border-t border-line" : ""}>
      <button type="button" onClick={onClick} className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-2.5 text-left hover:bg-surface-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-2 text-ink-2 [&_svg]:size-[19px]" aria-hidden>
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-[560] text-ink">{title}</span>
          <span className="block text-[13px] leading-[18px] text-ink-3">{sub}</span>
        </span>
        <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
      </button>
    </li>
  );
}

/** Save what came back from the referee link onto the letter (their edits become a new version). */
function applyRemoteShare(letterId: string, r: RemoteShare) {
  updateLetter(letterId, (l) => {
    const edits = r.refereeText && r.refereeText !== l.text && (r.status === "signed" || r.status === "changes");
    const lastRef = [...l.versions].reverse().find((v) => v.by === "referee");
    const fresh = edits && lastRef?.text !== r.refereeText;
    return {
      ...l,
      ...(fresh ? { text: r.refereeText!, versions: [...l.versions, { at: r.updatedAt, by: "referee" as const, label: r.status === "signed" ? "Approved" : "Edits", text: r.refereeText! }] } : {}),
      share: { link: r.link, expiresAt: r.expiresAt, canEdit: true, status: r.status, revoked: r.revoked, note: r.note, emailedAt: r.emailedAt },
    };
  });
}

const SHARE_ERRORS: Record<string, string> = {
  "signed-out": "Log in to create a review link.",
  "too-many": "You’ve made a lot of links today. Try again tomorrow.",
  "recently-emailed": "We emailed them recently. Copy the link and send it yourself instead.",
  "bad-email": "That email address doesn’t look right.",
  "email-failed": "Couldn’t send the email. Copy the link and send it yourself.",
  "bad-request": "Finish the draft first.",
};

function ReviewLink({ letter, referee, studentName, date, text }: { letter: LetterDraft; referee: string; studentName: string; date: number; text: string }) {
  const [busy, setBusy] = useState<null | "link" | "email" | "off">(null);
  const [email, setEmail] = useState(letter.refereeEmail);
  const live = letter.share?.link && !letter.share.revoked ? letter.share : null;

  const send = async (withEmail: boolean) => {
    setBusy(withEmail ? "email" : "link");
    if (withEmail && email !== letter.refereeEmail) updateLetter(letter.id, (l) => ({ ...l, refereeEmail: email.trim() }));
    const r = await createShare({ letterId: letter.id, text, studentName, refereeName: letter.refereeName, refereeEmail: withEmail ? email.trim() : letter.refereeEmail || undefined, details: letter.details, date, email: withEmail });
    setBusy(null);
    const share = r.ok ? r.share : r.share;
    if (share) applyRemoteShare(letter.id, share);
    if (r.ok) track(withEmail ? "referee_link_email" : "referee_link");
    if (!r.ok) return toast(SHARE_ERRORS[r.reason] ?? "Couldn’t create the link. Try again.", { tone: "error" });
    if (withEmail) toast(`Sent to ${email.trim()}.`);
    else
      void navigator.clipboard?.writeText(r.share.link).then(
        () => toast("Review link copied. Send it to your referee."),
        () => toast("Link ready."),
      );
  };

  return (
    <div className="flex flex-col gap-2.5 rounded-md bg-surface-2 p-3.5">
      <p className="text-[15px] font-semibold text-ink">Review link</p>
      <p className="-mt-1.5 text-[13px] leading-5 text-ink-3">
        {referee} opens it without an account, edits the letter, asks for changes or approves it, and downloads the PDF. You see what they did here.
      </p>
      {live && (
        <p className="break-all rounded-md bg-surface px-3 py-2 font-mono text-[13px] text-ink-2" data-testid="review-link">
          {live.link}
        </p>
      )}
      <Button block icon={<Link2 />} loading={busy === "link"} onClick={() => void send(false)}>
        {live ? "Update with my latest draft and copy" : "Create and copy link"}
      </Button>
      <TextField label={`${referee}’s email`} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@university.edu" />
      <Button block variant="secondary" icon={<Mail />} loading={busy === "email"} disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())} onClick={() => void send(true)}>
        Email them the link
      </Button>
      {live && (
        <Button
          block
          variant="text"
          icon={<Link2Off />}
          loading={busy === "off"}
          onClick={async () => {
            setBusy("off");
            await revokeShare(letter.id);
            setBusy(null);
            updateLetter(letter.id, (l) => ({ ...l, share: l.share ? { ...l.share, revoked: true } : null }));
            toast("Link turned off.");
          }}
        >
          Turn the link off
        </Button>
      )}
    </div>
  );
}

function ShareSheet({ open, onClose, letter, referee, onPdf, studentName, date, text }: { open: boolean; onClose: () => void; letter: LetterDraft; referee: string; onPdf: () => void; studentName: string; date: number; text: string }) {
  const signed = letter.share?.status === "signed";
  const subject = "Recommendation letter draft";
  const body = `Dear ${referee},\n\nThank you for agreeing to write my recommendation letter. Here is a draft to save you time. Please edit anything, and sign it only if you agree with it.\n\n${letter.text}\n`;
  const copy = () =>
    void navigator.clipboard?.writeText(letter.text).then(
      () => toast("Letter copied."),
      () => toast("Couldn’t copy in this browser.", { tone: "error" }),
    );
  return (
    <Sheet open={open} onClose={onClose} title="Send to your referee" description={`Send ${referee} the draft to edit and sign. It’s their letter, so they approve every word.`}>
      <div className="flex flex-col gap-2.5">
        {shareLinksOn() && <ReviewLink letter={letter} referee={referee} studentName={studentName} date={date} text={text} />}
        <Button block variant={shareLinksOn() ? "secondary" : "primary"} icon={<FileDown />} onClick={onPdf}>
          Download PDF
        </Button>
        {typeof navigator !== "undefined" && "share" in navigator && (
          <Button block variant="secondary" icon={<Share2 />} onClick={() => void navigator.share({ title: subject, text: body }).catch(() => {})}>
            Share via…
          </Button>
        )}
        {letter.refereeEmail && (
          <Button block variant="secondary" icon={<MessageSquareText />} href={`mailto:${encodeURIComponent(letter.refereeEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>
            Email the draft
          </Button>
        )}
        <Button block variant="secondary" icon={<Copy />} onClick={copy}>
          Copy the letter text
        </Button>
        <div className="mt-2 overflow-hidden rounded-md bg-surface-2">
          <Switch
            checked={signed}
            onChange={(v) => {
              updateLetter(letter.id, (l) => ({ ...l, share: { link: "", expiresAt: 0, canEdit: false, revoked: false, ...(l.share ?? {}), status: v ? "signed" : "not-opened" } }));
              if (v) haptic("success");
            }}
            label={`${referee} has signed it`}
            description="Tick this once your referee returns the signed letter, so your checklist is up to date."
          />
        </div>
      </div>
    </Sheet>
  );
}

function HistorySheet({ open, onClose, letter, referee }: { open: boolean; onClose: () => void; letter: LetterDraft; referee: string }) {
  const list = letter.versions.map((v, i) => ({ ...v, n: i + 1, text: v.text || letter.text })).reverse();
  const by = (b: "you" | "referee" | "ai") => (b === "you" ? "You" : b === "referee" ? `${referee} (referee)` : "AI draft");
  return (
    <Sheet open={open} onClose={onClose} title="Version history" description="Every change is kept. Restoring makes a new version.">
      <ul className="overflow-hidden rounded-md bg-surface-2">
        {list.map((v, i) => (
          <li key={v.n} className={cn("flex min-h-16 items-center gap-3 px-4 py-3", i && "border-t border-line")}>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-ink">Version {v.n}</span>
              <span className="block text-[13px] text-ink-3">
                {whenLabel(v.at)} · {by(v.by)}
                {v.label && v.label !== "AI draft" && v.label !== "Your edits" ? ` · ${v.label}` : ""}
              </span>
            </span>
            {i === 0 ? (
              <Badge tone="accent">Current</Badge>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  updateLetter(letter.id, (l) => ({ ...l, text: v.text, versions: [...l.versions, { at: Date.now(), by: "you", label: `Restored version ${v.n}`, text: v.text }] }));
                  toast(`Version ${v.n} restored.`);
                  onClose();
                }}
              >
                Restore
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
