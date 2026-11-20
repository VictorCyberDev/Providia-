"use client";
import { PROVIDERS } from "@/lib/company";
import type { Opportunity } from "@/data";
import { DEMO_MODE } from "@/lib/config";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Eye, FileQuestion, Lock, RefreshCw, ShieldCheck, Sparkles, ThumbsDown, ThumbsUp, UserRoundCheck, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Skeleton, StateView } from "@/components/ui/States";
import { Switch } from "@/components/ui/Switch";
import { toast } from "@/components/ui/Toast";
import { VoiceButton, appendSpoken } from "@/components/ui/VoiceButton";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { fadeUp, useVariants } from "@/lib/motion";
import { actions, useHydrated, useStore, type Draft, type State } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";
import { services } from "@/services";
import type { StatementContext, StatementRefine } from "@/services/types";
import { ws } from "./actions";
import { aiCharsFor, aiShare, trackEdit } from "./authorship";
import { FREE_AI_DRAFTS, firstName, needsGuardian, oppFor, wordCount, wordLimitFor } from "./model";
import { AiLabel, Cue, PillChip, SectionLabel, SubHeader } from "./ui";
import { StatementCheck } from "@/components/coach/StatementCheck";
import { track } from "@/lib/analytics";

const selApps = (s: State) => s.applications;
const selUser = (s: State) => s.user;
const selProfile = (s: State) => s.profile;
const selAiConsent = (s: State) => s.consents.aiProfile;
const selPlan = (s: State) => s.plan;

type Field = "course" | "level" | "cgpa";
const FIELD_LABEL: Record<Field, string> = { course: "Course", level: "Level", cgpa: "CGPA" };

export function StatementFlow({ appId, opportunities = [] }: { appId: string; opportunities?: readonly Opportunity[] }) {
  const hydrated = useHydrated();
  const app = useStore(selApps).find((a) => a.id === appId);
  const user = useStore(selUser);
  const profile = useStore(selProfile);
  const aiConsent = useStore(selAiConsent);
  const plan = useStore(selPlan);
  const opp = useMemo(() => (app ? oppFor(app.oppId, opportunities) : null), [app, opportunities]);
  const [view, setView] = useState<"chat" | "draft" | null>(null);
  const [fields, setFields] = useState<Field[]>(["course", "level"]);

  if (!hydrated) return <FlowSkeleton />;
  if (!app || !opp)
    return (
      <div className="mx-auto max-w-2xl">
        <SubHeader title="Personal statement" back="/app/applications" />
        <StateView icon={<FileQuestion />} title="We couldn’t find this application" body="It may have been removed." action={<Button href="/app/applications">Back to Applications</Button>} />
      </div>
    );

  const hasDraft = Boolean(app.statement?.text.trim());
  const current = view ?? (hasDraft ? "draft" : "chat");
  const back = `/app/applications/${app.id}`;
  const limit = wordLimitFor(opp);
  const ctxBase: Omit<StatementContext, "answers"> = {
    firstName: firstName(user?.fullName),
    course: fields.includes("course") ? profile.course : "",
    level: fields.includes("level") ? profile.yearOfStudy || profile.level : "",
    programme: opp.title,
    prompt: opp.statementPrompt?.prompt,
    words: limit,
  };
  const draftsLeft = plan.tier === "plus" ? Infinity : Math.max(0, FREE_AI_DRAFTS - plan.aiDraftsUsed);

  // Gates: under-18 without guardian approval, then the "Let AI read my profile" consent.
  if (needsGuardian(profile))
    return (
      <div className="mx-auto max-w-xl">
        <SubHeader title="Personal statement" subtitle="AI drafting" back={back} />
        <div className="rounded-lg bg-surface shadow-1">
          <StateView
            icon={<UserRoundCheck />}
            tone="warning"
            title="AI drafting needs your guardian’s OK"
            body="Because you’re under 18, a parent or guardian needs to approve AI features first. You can still write your statement yourself."
            action={
              <>
                <Button href="/app/me">Ask my guardian</Button>
                <Button variant="secondary" onClick={() => setView("draft")}>
                  Write it myself
                </Button>
              </>
            }
          />
        </div>
      </div>
    );

  if (!aiConsent.on && current === "chat")
    return <ConsentGate back={back} fields={fields} setFields={setFields} onWriteMyself={() => setView("draft")} />;

  return current === "chat" ? (
    <Interview key="chat" appId={app.id} back={back} ctx={ctxBase} fields={fields} setFields={setFields} draftsLeft={draftsLeft} redo={hasDraft} onDone={() => setView("draft")} onCancel={hasDraft ? () => setView("draft") : undefined} />
  ) : (
    <DraftEditor key="draft" appId={app.id} draft={app.statement} back={back} ctx={ctxBase} limit={limit} draftsLeft={draftsLeft} aiOn={aiConsent.on} onRedo={() => setView("chat")} />
  );
}

/* ---------------- Consent gate ---------------- */

function ConsentGate({ back, fields, setFields, onWriteMyself }: { back: string; fields: Field[]; setFields: (f: Field[]) => void; onWriteMyself: () => void }) {
  const [on, setOn] = useState(false);
  return (
    <div className="mx-auto max-w-xl">
      <SubHeader title="Personal statement" subtitle="Before the AI helps" back={back} />
      <div className="space-y-4">
        <section className="rounded-lg bg-surface p-5 shadow-1" aria-labelledby="ai-consent-h">
          <span className="mb-4 grid size-12 place-items-center rounded-[14px] bg-accent-soft text-accent-soft-ink">
            <Sparkles aria-hidden className="size-6" strokeWidth={1.8} />
          </span>
          <h2 id="ai-consent-h" className="text-[22px] font-bold leading-7 tracking-[-0.02em] text-ink">
            Let AI read your profile for this draft?
          </h2>
          <p className="mt-2 text-[15px] leading-[21px] text-ink-3">The AI asks you 3 questions, then drafts from your answers. It needs your OK to read a few profile fields.</p>

          <dl className="mt-5 space-y-3.5 text-[15px] leading-[21px]">
            <div>
              <dt className="font-semibold text-ink">What it reads</dt>
              <dd className="text-ink-2">Only the fields and Vault files you pick for this draft, plus your 3 answers. Nothing else.</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">What it never does</dt>
              <dd className="text-ink-2">Your data is never used to train AI models. The draft is saved only to your application.</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Who processes it</dt>
              <dd className="text-ink-2">
                An AI model run by our sub-processor, {PROVIDERS.ai.who}, under contract.{DEMO_MODE ? " In this demo, drafts are canned samples and nothing leaves your browser." : ""}
              </dd>
            </div>
          </dl>

          <FieldPicker fields={fields} setFields={setFields} className="mt-5" />

          <div className="-mx-4 mt-4 rounded-md bg-surface-2">
            <Switch
              checked={on}
              onChange={(v) => {
                setOn(v);
                if (v) {
                  actions.setAccountConsent("aiProfile", true, "ai-draft");
                  toast("AI can read the fields you picked. Turn it off anytime in Me › Privacy.");
                }
              }}
              label="Let AI read my profile"
              description="You can turn this off anytime in Me › Privacy."
            />
          </div>
        </section>
        <Button variant="text" block onClick={onWriteMyself}>
          Write it myself instead
        </Button>
      </div>
    </div>
  );
}

function FieldPicker({ fields, setFields, className }: { fields: Field[]; setFields: (f: Field[]) => void; className?: string }) {
  return (
    <fieldset className={className}>
      <legend className="mb-2 text-[13px] font-[650] uppercase tracking-[0.02em] text-ink-3">Fields for this draft</legend>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(FIELD_LABEL) as Field[]).map((f) => (
          <PillChip key={f} active={fields.includes(f)} onClick={() => setFields(fields.includes(f) ? fields.filter((x) => x !== f) : [...fields, f])}>
            {FIELD_LABEL[f]}
          </PillChip>
        ))}
        <span className="inline-flex h-8 items-center px-1 text-[13px] text-ink-3">Vault files: none</span>
      </div>
    </fieldset>
  );
}

/* ---------------- 10.3 · AI asks first ---------------- */

function Interview({
  appId,
  back,
  ctx,
  fields,
  setFields,
  draftsLeft,
  redo,
  onDone,
  onCancel,
}: {
  appId: string;
  back: string;
  ctx: Omit<StatementContext, "answers">;
  fields: Field[];
  setFields: (f: Field[]) => void;
  draftsLeft: number;
  redo: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const app = useStore(selApps).find((a) => a.id === appId);
  const questions = useMemo(() => services.ai.interview(ctx), [ctx]);
  const [answers, setAnswers] = useState<string[]>(() => (!redo && app?.statement?.answers.length && !app.statement.text ? app.statement.answers.slice(0, 3) : []));
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [stream, setStream] = useState("");
  const [showFields, setShowFields] = useState(false);
  const online = useOnline();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const item = useVariants(fadeUp);
  const step = Math.min(answers.length, 2);
  const allAnswered = answers.length >= 3;

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (!answers.length) return;
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [answers.length, stream]);

  const generate = useCallback(
    async (all: string[]) => {
      if (draftsLeft <= 0 || !online) return;
      const ctl = new AbortController();
      abort.current = ctl;
      setStreaming(true);
      setStream("");
      let text = "";
      track("statement_ai_draft");
      await services.ai.statement({ ...ctx, answers: all }, { signal: ctl.signal, onToken: (t) => ((text += t), setStream(text)) });
      if (ctl.signal.aborted) return;
      ws.useAiDraft();
      ws.saveDraft(appId, { text, answers: all, aiChars: aiCharsFor(text, all), savedAt: null, feedback: undefined, feedbackNote: undefined });
      setStreaming(false);
      haptic("success");
      onDone();
    },
    [appId, ctx, draftsLeft, online, onDone],
  );

  const send = () => {
    const v = input.trim();
    if (!v || allAnswered) return;
    const next = [...answers, v];
    setAnswers(next);
    setInput("");
    haptic("tap");
    if (!redo) ws.saveDraft(appId, { answers: next });
    if (next.length === 3) void generate(next);
    else setTimeout(() => inputRef.current?.focus(), 50);
  };

  const subtitle = streaming ? "Writing your draft…" : allAnswered ? "All 3 answered" : `Question ${answers.length + 1} of 3`;

  return (
    <div className="mx-auto flex max-w-xl flex-col">
      <SubHeader
        title="Personal statement"
        subtitle={subtitle}
        back={back}
        right={
          onCancel ? (
            <Button variant="text" size="sm" onClick={onCancel}>
              Cancel
            </Button>
          ) : undefined
        }
      />

      <button
        type="button"
        onClick={() => setShowFields(true)}
        className="mb-4 flex min-h-11 items-center gap-2 self-start rounded-full bg-surface-2 px-3.5 text-[13px] font-medium text-ink-2 hover:bg-surface-3"
      >
        <Eye aria-hidden className="size-4" strokeWidth={1.8} />
        AI can read: {fields.length ? fields.map((f) => FIELD_LABEL[f]).join(", ") : "only your answers"} · <span className="font-semibold text-accent-soft-ink">Change</span>
      </button>

      <div className="flex flex-col gap-4" aria-live="polite">
        {questions.slice(0, step + 1).map((q, i) => (
          <motion.div key={i} variants={item} initial="hidden" animate="show" className="flex flex-col gap-3">
            <div className="max-w-[88%] self-start rounded-[20px_20px_20px_6px] bg-surface px-4 py-3.5 text-[16px] leading-[23px] text-ink shadow-1">
              <span className="sr-only">AI question {i + 1} of 3: </span>
              {q.question}
            </div>
            {i === answers.length && !allAnswered && (
              <div className="flex flex-wrap gap-2" aria-label="Suggestions to start your answer">
                {q.chips.map((c) => (
                  <PillChip
                    key={c}
                    onClick={() => {
                      setInput((v) => (v ? v : `${c}: `));
                      inputRef.current?.focus();
                    }}
                  >
                    {c}
                  </PillChip>
                ))}
              </div>
            )}
            {answers[i] && (
              <div className="max-w-[88%] self-end whitespace-pre-wrap rounded-[20px_20px_6px_20px] bg-accent px-4 py-3.5 text-[16px] leading-[23px] text-accent-ink">
                <span className="sr-only">Your answer: </span>
                {answers[i]}
              </div>
            )}
          </motion.div>
        ))}
      </div>

      {allAnswered && (
        <div className="mt-5">
          {draftsLeft <= 0 ? (
            <LimitCard onWriteMyself={onDone} answersSaved />
          ) : !online && !streaming ? (
            <Cue tone="neutral" icon={<WifiOff aria-hidden />}>
              AI drafting needs a connection. Your answers are saved.{" "}
              <button type="button" className="font-semibold text-accent-soft-ink underline" onClick={() => void generate(answers)}>
                Try again
              </button>
            </Cue>
          ) : (
            <div className="rounded-lg bg-surface p-[18px] shadow-1" aria-busy={streaming}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[13px] font-[650] uppercase tracking-[0.02em] text-ink-3">Your draft</span>
                <AiLabel />
              </div>
              <p aria-live="polite" className="min-h-24 whitespace-pre-wrap text-[17px] leading-[27px] text-ink">
                {stream}
                {streaming && <span aria-hidden className="ml-0.5 inline-block h-5 w-0.5 translate-y-1 animate-pulse bg-accent" />}
              </p>
            </div>
          )}
        </div>
      )}
      {!allAnswered && (
        <div className="mt-6 space-y-2.5">
          <p className="px-1 text-[13px] leading-[18px] text-ink-3">Answer in your own words. Short is fine. The AI works only from what you tell it and the profile fields you allowed.</p>
          <form
            className="flex items-end gap-2 rounded-[22px] bg-surface p-1.5 shadow-1 focus-within:shadow-[0_0_0_2px_var(--pv-accent)]"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <label htmlFor="pv-answer" className="sr-only">
              Your answer to question {answers.length + 1}
            </label>
            <textarea
              id="pv-answer"
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
                // Keep the send button clear of the tab bar and the floating Ask pill as the answer grows.
                if (e.target.getBoundingClientRect().bottom > window.innerHeight - 150) endRef.current?.scrollIntoView({ block: "end" });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="Type, or tap the mic and talk…"
              className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-[16px] leading-6 text-ink placeholder:text-ink-3 focus-visible:outline-none"
            />
            <VoiceButton
              onText={(t) => {
                setInput((v) => appendSpoken(v, t));
                requestAnimationFrame(() => {
                  const el = inputRef.current;
                  if (el) {
                    el.style.height = "auto";
                    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
                  }
                });
              }}
            />
            <button
              type="submit"
              aria-label="Send answer"
              disabled={!input.trim()}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition-transform active:scale-[0.94] disabled:opacity-40"
            >
              <ArrowUp aria-hidden className="size-5" strokeWidth={2} />
            </button>
          </form>
          {draftsLeft !== Infinity && (
            <p className="px-1 text-[12px] leading-4 text-ink-3">
              Free plan: {draftsLeft} of {FREE_AI_DRAFTS} AI drafts left this month.
            </p>
          )}
        </div>
      )}

      {/* Scroll target sits below the composer, with room for the floating Ask pill and tab bar. */}
      <div ref={endRef} aria-hidden className="h-px scroll-mb-[calc(var(--pv-tabbar-h)+env(safe-area-inset-bottom)+84px)] lg:scroll-mb-24" />

      <Sheet open={showFields} onClose={() => setShowFields(false)} title="What the AI can read" description="Only for this draft. Your 3 answers are always included.">
        <FieldPicker fields={fields} setFields={setFields} />
        <p className="mt-4 text-[13px] leading-5 text-ink-3">
          To stop AI reading your profile altogether, turn off “Let AI read my profile” in{" "}
          <Link href="/app/me" className="font-semibold text-accent-soft-ink underline">
            Me › Privacy
          </Link>
          .
        </p>
      </Sheet>
    </div>
  );
}

/* ---------------- Plan limit (14.6-style calm upsell) ---------------- */

function LimitCard({ onWriteMyself, answersSaved }: { onWriteMyself: () => void; answersSaved?: boolean }) {
  return (
    <section className="rounded-lg bg-surface p-5 shadow-1" aria-labelledby="limit-h">
      <span className="mb-3 grid size-11 place-items-center rounded-[14px] bg-surface-2 text-ink-2">
        <Lock aria-hidden className="size-5" strokeWidth={1.8} />
      </span>
      <h2 id="limit-h" className="text-[19px] font-bold tracking-[-0.02em] text-ink">
        You’ve used your {FREE_AI_DRAFTS} free AI drafts this month
      </h2>
      <p className="mt-1.5 text-[15px] leading-[21px] text-ink-3">
        {answersSaved ? "Your answers are saved. " : ""}You can write the draft yourself now, or remove the monthly limit on drafts with Plus. Free drafts reset on the 1st.
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Button className="sm:flex-1" onClick={onWriteMyself}>
          Write it myself
        </Button>
        <Button variant="secondary" className="sm:flex-1" href="/app/plan">
          See Plus
        </Button>
      </div>
    </section>
  );
}

/* ---------------- 10.4 · Draft + refine + review cue ---------------- */

const REFINES: Array<{ mode: StatementRefine; label: string }> = [
  { mode: "shorter", label: "Shorter" },
  { mode: "warmer", label: "Warmer" },
  { mode: "formal", label: "More formal" },
  { mode: "opening", label: "Stronger opening" },
];

function DraftEditor({
  appId,
  draft,
  back,
  ctx,
  limit,
  draftsLeft,
  aiOn,
  onRedo,
}: {
  appId: string;
  draft: Draft | null;
  back: string;
  ctx: Omit<StatementContext, "answers">;
  limit: number;
  draftsLeft: number;
  aiOn: boolean;
  onRedo: () => void;
}) {
  const router = useRouter();
  const online = useOnline();
  const answers = useMemo(() => draft?.answers ?? [], [draft?.answers]);
  const [text, setText] = useState(draft?.text ?? "");
  const [aiChars, setAiChars] = useState(draft?.aiChars ?? 0);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved">("idle");
  const [suggest, setSuggest] = useState<{ mode: StatementRefine; label: string; text: string; done: boolean } | null>(null);
  const [limitOpen, setLimitOpen] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const saveT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const words = wordCount(text);
  const share = aiShare(text, aiChars);
  const hasAi = aiChars > 0;

  // Land on the review cue, not wherever the interview left the scroll.
  useEffect(() => window.scrollTo({ top: 0 }), []);
  useEffect(
    () => () => {
      abort.current?.abort();
      if (saveT.current) clearTimeout(saveT.current);
    },
    [],
  );
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);

  const persist = (t: string, ai: number) => {
    setSaved("saving");
    if (saveT.current) clearTimeout(saveT.current);
    saveT.current = setTimeout(() => {
      ws.saveDraft(appId, { text: t, aiChars: ai, answers });
      setSaved("saved");
    }, 600);
  };

  const onType = (next: string) => {
    const ai = trackEdit(text, aiChars, next, "user", answers);
    setText(next);
    setAiChars(ai);
    persist(next, ai);
  };

  const runRefine = async (mode: StatementRefine, label: string) => {
    if (!aiOn) {
      toast("Turn on “Let AI read my profile” to use suggestions.", { tone: "info" });
      return;
    }
    if (mode === "regenerate" && draftsLeft <= 0) {
      setLimitOpen(true);
      return;
    }
    if (!online) {
      toast("Suggestions need a connection. Your draft is saved.", { tone: "info" });
      return;
    }
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setSuggest({ mode, label, text: "", done: false });
    let out = "";
    await services.ai.refine(mode, { ...ctx, answers, text }, { signal: ctl.signal, onToken: (t) => ((out += t), setSuggest({ mode, label, text: out, done: false })) });
    if (ctl.signal.aborted) return;
    if (mode === "regenerate") ws.useAiDraft();
    setSuggest({ mode, label, text: out, done: true });
  };

  const apply = () => {
    if (!suggest) return;
    const next = suggest.text.trim();
    const ai = trackEdit(text, aiChars, next, "ai", answers);
    setText(next);
    setAiChars(ai);
    persist(next, ai);
    setSuggest(null);
    haptic("select");
    toast("Suggestion applied. Undo by editing, or ask for another.", { tone: "info" });
  };

  const useDraft = () => {
    if (saveT.current) clearTimeout(saveT.current);
    ws.saveDraft(appId, { text, aiChars, answers, savedAt: Date.now() });
    ws.setChecked(appId, "statement", true);
    toast("Saved to your application. Submit it on the official portal.");
    router.push(back);
  };

  const over = words > limit;

  return (
    <div className="mx-auto max-w-xl">
      <SubHeader
        title="Your draft"
        subtitle={
          <span className={cn("tabular", over && "font-semibold text-warning")}>
            {words} / {limit} words{over ? ` · ${words - limit} over` : ""}
          </span>
        }
        back={back}
      />

      <div className="flex flex-col gap-3.5">
        <Cue tone="warning" icon={<Eye aria-hidden />}>
          <b>You review before submitting.</b> This is a starting point in your voice. Edit anything.
        </Cue>

        <div className="rounded-lg bg-surface shadow-1 focus-within:shadow-[0_0_0_2px_var(--pv-accent)]">
          <div className="flex items-center justify-between gap-2 px-[18px] pt-3.5">
            {hasAi ? <AiLabel /> : <span className="text-[13px] font-semibold text-ink-3">Written by you</span>}
            <span className="text-[12px] text-ink-3" role="status" aria-live="polite">
              {saved === "saving" ? "Saving…" : saved === "saved" ? "Saved" : ""}
            </span>
          </div>
          <label htmlFor="pv-draft" className="sr-only">
            Your personal statement
          </label>
          <textarea
            id="pv-draft"
            ref={area}
            value={text}
            onChange={(e) => onType(e.target.value)}
            placeholder="Start with a moment: a problem you noticed and what you did about it."
            className="block min-h-[260px] w-full resize-none bg-transparent px-[18px] pb-[18px] pt-2 text-[17px] leading-[27px] text-ink placeholder:text-ink-3 focus-visible:outline-none"
          />
        </div>

        <AuthorshipMeter share={share} hasText={text.trim().length > 0} />

        <StatementCheck appId={appId} text={text} prompt={ctx.prompt ?? ""} words={limit} />

        {aiOn && text.trim() && (
          <section className="space-y-2" aria-labelledby="refine-h">
            <SectionLabel id="refine-h">Refine</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {REFINES.map((r) => (
                <PillChip key={r.mode} active={suggest?.mode === r.mode} disabled={Boolean(suggest && !suggest.done)} onClick={() => void runRefine(r.mode, r.label)}>
                  {r.label}
                </PillChip>
              ))}
            </div>
          </section>
        )}

        <AnimatePresence>
          {suggest && (
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-lg bg-surface p-[18px] shadow-[inset_0_0_0_1.5px_var(--pv-info)]"
              aria-labelledby="sugg-h"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 id="sugg-h" className="text-[15px] font-[650] text-ink">
                  Suggestion · {suggest.label}
                </h2>
                <AiLabel />
              </div>
              <p aria-live="polite" aria-busy={!suggest.done} className="whitespace-pre-wrap text-[16px] leading-[25px] text-ink-2">
                {suggest.text || "Thinking…"}
              </p>
              <p className="mt-3 text-[13px] leading-[18px] text-ink-3">Nothing changes unless you apply it.</p>
              <div className="mt-3 flex gap-2">
                <Button size="md" variant="quiet" className="flex-1" onClick={() => (abort.current?.abort(), setSuggest(null))}>
                  Keep mine
                </Button>
                <Button size="md" variant="soft" className="flex-1" disabled={!suggest.done} onClick={apply}>
                  Apply suggestion
                </Button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {hasAi && <DraftFeedback appId={appId} draft={draft} />}

        <div className="mt-1 flex gap-2.5">
          {aiOn && (
            <Button variant="secondary" className="shrink-0 px-4" icon={<RefreshCw />} onClick={() => void runRefine("regenerate", "Regenerate")} disabled={Boolean(suggest && !suggest.done) || !answers.length}>
              Regenerate
            </Button>
          )}
          <Button className="min-w-0 flex-1" onClick={useDraft} disabled={!text.trim()}>
            Use this draft
          </Button>
        </div>
        <p className="px-1 text-center text-[13px] leading-5 text-ink-3">
          “Use this draft” only saves it to your application. You submit on the official portal.
          {aiOn && draftsLeft !== Infinity ? ` Free plan: ${draftsLeft} of ${FREE_AI_DRAFTS} AI drafts left this month.` : ""}
        </p>
        {aiOn && (
          <Button variant="text" size="md" className="self-center" onClick={onRedo}>
            Answer the 3 questions again
          </Button>
        )}
      </div>

      <Sheet open={limitOpen} onClose={() => setLimitOpen(false)} title="No AI drafts left this month" hideTitle>
        <LimitCard onWriteMyself={() => setLimitOpen(false)} />
      </Sheet>
    </div>
  );
}

function AuthorshipMeter({ share, hasText }: { share: number; hasText: boolean }) {
  if (!hasText) return null;
  return (
    <div className="rounded-md bg-surface-2 px-4 py-3">
      <div className="flex items-center gap-2 text-[14px] font-medium text-ink-2">
        <ShieldCheck aria-hidden className="size-4 shrink-0 text-ink-3" strokeWidth={1.8} />
        <span>{share === 0 ? "All of this text is yours." : share >= 100 ? "All of this text came from AI suggestions." : `About ${share}% of this text came from AI suggestions`}</span>
      </div>
      <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <span className="h-full bg-ink-2" style={{ width: `${100 - share}%` }} />
        <span className="h-full bg-info" style={{ width: `${share}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-[12px] text-ink-3" aria-hidden>
        <span>Your words</span>
        <span>AI suggestions</span>
      </div>
    </div>
  );
}

/* ---------------- 19.1 · Thumbs + one line ---------------- */

function DraftFeedback({ appId, draft }: { appId: string; draft: Draft | null }) {
  const [vote, setVote] = useState<"up" | "down" | null>(draft?.feedback ?? null);
  const [note, setNote] = useState(draft?.feedbackNote ?? "");
  const [sent, setSent] = useState(Boolean(draft?.feedbackNote));
  const pick = (v: "up" | "down") => {
    setVote(v);
    setSent(false);
    ws.saveDraft(appId, { feedback: v });
    haptic("select");
  };
  return (
    <section className="rounded-md bg-surface p-4 shadow-1" aria-labelledby="fb-h">
      <div className="flex items-center gap-3">
        <h2 id="fb-h" className="flex-1 text-[15px] font-[650] text-ink">
          Was this draft helpful?
        </h2>
        <button type="button" aria-label="Helpful" aria-pressed={vote === "up"} onClick={() => pick("up")} className={cn("grid size-11 place-items-center rounded-full transition-colors", vote === "up" ? "bg-accent-soft text-accent-soft-ink" : "bg-surface-2 text-ink-2 hover:bg-surface-3")}>
          <ThumbsUp aria-hidden className="size-5" strokeWidth={1.8} />
        </button>
        <button type="button" aria-label="Not helpful" aria-pressed={vote === "down"} onClick={() => pick("down")} className={cn("grid size-11 place-items-center rounded-full transition-colors", vote === "down" ? "bg-surface-3 text-ink" : "bg-surface-2 text-ink-2 hover:bg-surface-3")}>
          <ThumbsDown aria-hidden className="size-5" strokeWidth={1.8} />
        </button>
      </div>
      {vote && !sent && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ws.saveDraft(appId, { feedbackNote: note.trim() });
            setSent(true);
            toast("Thanks. That goes straight to the team.");
          }}
        >
          <label htmlFor="pv-fb" className="sr-only">
            One line on why (optional)
          </label>
          <input
            id="pv-fb"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={140}
            placeholder="One line on why (optional)"
            className="h-11 min-w-0 flex-1 rounded-sm border-[1.5px] border-line bg-surface px-3 text-[15px] text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-none"
          />
          <Button size="md" variant="quiet" type="submit">
            Send
          </Button>
        </form>
      )}
      {sent && <p className="mt-2 text-[13px] text-ink-3">Thanks for the feedback.</p>}
    </section>
  );
}

function FlowSkeleton() {
  return (
    <div className="mx-auto max-w-xl space-y-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-[60px] w-full rounded-none lg:h-16 lg:rounded-md" />
      <Skeleton className="h-12 w-full rounded-[14px]" />
      <Skeleton className="h-72 w-full rounded-lg" />
      <Skeleton className="h-14 w-full rounded-md" />
    </div>
  );
}
