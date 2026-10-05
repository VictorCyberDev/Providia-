"use client";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, ChevronRight, MessageCircleQuestion, RotateCcw, Sparkles, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextArea } from "@/components/ui/Field";
import { StateView } from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { VoiceButton, appendSpoken } from "@/components/ui/VoiceButton";
import { AiLabel, Cue, PillChip, SectionLabel, SubHeader } from "@/components/workspace/ui";
import { oppFor } from "@/components/workspace/model";
import { AI_ON } from "@/lib/config";
import { COACH_ERRORS, interviewFeedback, interviewQuestions, type InterviewFeedback } from "@/lib/aiCoach";
import { cn } from "@/lib/cn";
import { useStore, type State } from "@/lib/store";
import { CoachUpsell, scholarshipCtx, usePlus } from "./shared";
import { track } from "@/lib/analytics";

const selApps = (s: State) => s.applications;
const selSaved = (s: State) => s.saved;
const selProfile = (s: State) => s.profile;

type Turn = { q: string; answer: string; feedback: InterviewFeedback | null };
type Stage = { kind: "setup" } | { kind: "loading" } | { kind: "practice"; ref: string; turns: Turn[]; i: number } | { kind: "done"; turns: Turn[] } | { kind: "upsell" };

const newRef = () => `iv_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return toast("Your browser can’t read aloud.");
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-GB";
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

/** Mock scholarship interview: likely questions for the award, answered by voice or typing, with feedback on each answer. */
export function InterviewPractice() {
  const params = useSearchParams();
  const apps = useStore(selApps);
  const saved = useStore(selSaved);
  const profile = useStore(selProfile);
  const plus = usePlus();
  const [pick, setPick] = useState<string>(params.get("opp") ?? (params.get("app") ? (apps.find((a) => a.id === params.get("app"))?.oppId ?? "") : ""));
  const [stage, setStage] = useState<Stage>({ kind: "setup" });

  const choices = useMemo(() => {
    const ids = [...new Set([...apps.map((a) => a.oppId), ...saved])];
    return ids.map((id) => ({ id, title: oppFor(id).shortTitle || oppFor(id).title })).filter((c) => !oppFor(c.id).missing).slice(0, 8);
  }, [apps, saved]);

  useEffect(() => () => void (typeof window !== "undefined" && window.speechSynthesis?.cancel()), []);

  if (!AI_ON) {
    return (
      <div className="mx-auto max-w-xl">
        <SubHeader title="Interview practice" back="/app/applications" />
        <StateView icon={<MessageCircleQuestion />} title="Interview practice is switched off" body="Check back soon." />
      </div>
    );
  }

  const start = async () => {
    setStage({ kind: "loading" });
    const ref = newRef();
    const r = await interviewQuestions(ref, scholarshipCtx(pick), { level: profile.level, course: profile.course, institution: profile.institution, country: profile.country });
    if (!r.ok) {
      if (r.reason === "free-feature") return setStage({ kind: "upsell" });
      setStage({ kind: "setup" });
      return toast(COACH_ERRORS[r.reason] ?? COACH_ERRORS.busy!, { tone: "error" });
    }
    if (!r.data.questions.length) {
      setStage({ kind: "setup" });
      return toast(COACH_ERRORS.busy!, { tone: "error" });
    }
    track("interview_start");
    setStage({ kind: "practice", ref, i: 0, turns: r.data.questions.map((q) => ({ q, answer: "", feedback: null })) });
  };

  return (
    <div className="mx-auto max-w-xl">
      <SubHeader title="Interview practice" subtitle={stage.kind === "practice" ? `Question ${stage.i + 1} of ${stage.turns.length}` : "Practise out loud, get feedback"} back="/app/applications" />

      {stage.kind === "setup" || stage.kind === "loading" ? (
        <div className="flex flex-col gap-4">
          <p className="px-1 text-[16px] leading-6 text-ink-2">The panel’s likely questions, one at a time. Answer out loud with the mic (or type), and get honest feedback on each answer.</p>
          <section className="space-y-2.5" aria-labelledby="iv-for">
            <SectionLabel id="iv-for">Practise for</SectionLabel>
            <div className="flex flex-wrap gap-2">
              <PillChip active={!pick} onClick={() => setPick("")}>
                Any scholarship
              </PillChip>
              {choices.map((c) => (
                <PillChip key={c.id} active={pick === c.id} onClick={() => setPick(c.id)}>
                  {c.title}
                </PillChip>
              ))}
            </div>
          </section>
          <Button block icon={<Sparkles />} loading={stage.kind === "loading"} onClick={() => void start()}>
            Start practice
          </Button>
          <p className="px-1 text-center text-[13px] leading-5 text-ink-3">{plus ? "Plus: unlimited practice." : "Free plan: 1 practice session a month. Plus: unlimited."}</p>
        </div>
      ) : stage.kind === "upsell" ? (
        <CoachUpsell title="You’ve used this month’s free practice" body="Plus gives you unlimited interview practice for every scholarship, plus unlimited statement checks, CV polishing and letters." />
      ) : stage.kind === "practice" ? (
        <PracticeTurn
          key={stage.i}
          stage={stage}
          oppId={pick}
          onUpsell={() => setStage({ kind: "upsell" })}
          onChange={(turns, i) => setStage(i >= turns.length ? { kind: "done", turns } : { ...stage, turns, i })}
        />
      ) : (
        <Summary turns={stage.turns} onAgain={() => setStage({ kind: "setup" })} />
      )}
    </div>
  );
}

function PracticeTurn({ stage, oppId, onChange, onUpsell }: { stage: Extract<Stage, { kind: "practice" }>; oppId: string; onChange: (turns: Turn[], i: number) => void; onUpsell: () => void }) {
  const turn = stage.turns[stage.i]!;
  const [answer, setAnswer] = useState(turn.answer);
  const [interim, setInterim] = useState("");
  const [busy, setBusy] = useState(false);
  const [fb, setFb] = useState<InterviewFeedback | null>(turn.feedback);
  const last = stage.i === stage.turns.length - 1;

  const save = (patch: Partial<Turn>) => stage.turns.map((t, j) => (j === stage.i ? { ...t, answer, ...patch } : t));

  const getFeedback = async () => {
    setBusy(true);
    const r = await interviewFeedback(stage.ref, scholarshipCtx(oppId), turn.q, answer);
    setBusy(false);
    if (!r.ok) return r.reason === "free-feature" ? onUpsell() : toast(COACH_ERRORS[r.reason] ?? COACH_ERRORS.busy!, { tone: "error" });
    track("interview_answer");
    setFb(r.data);
    onChange(save({ feedback: r.data }), stage.i);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-lg bg-surface p-[18px] shadow-1">
        <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">The panel asks</p>
        <p className="mt-1.5 text-[20px] font-[650] leading-7 text-ink" data-testid="iv-question">
          {turn.q}
        </p>
        <Button size="sm" variant="quiet" className="mt-3" icon={<Volume2 />} onClick={() => speak(turn.q)}>
          Hear it
        </Button>
      </div>

      <div className="relative">
        <TextArea
          label="Your answer"
          hideLabel
          value={answer}
          onChange={(e) => {
            setAnswer(e.target.value);
            setFb(null);
          }}
          placeholder="Tap the mic and answer as you would in the room. Aim for about a minute."
          className="min-h-44 pr-14 text-[17px]"
        />
        <div className="absolute bottom-2.5 right-2.5">
          <VoiceButton
            label="Answer out loud"
            onText={(t) => {
              setAnswer((v) => appendSpoken(v, t));
              setFb(null);
            }}
            onInterim={setInterim}
          />
        </div>
      </div>
      {interim && <p className="-mt-2 px-1 text-[14px] italic text-ink-3">{interim}…</p>}

      {fb && <FeedbackCard fb={fb} />}

      <div className="flex gap-2.5">
        {!fb ? (
          <>
            <Button variant="secondary" className="shrink-0 px-4" onClick={() => onChange(save({}), stage.i + 1)}>
              Skip
            </Button>
            <Button className="min-w-0 flex-1" icon={<Sparkles />} loading={busy} disabled={answer.trim().length < 5} onClick={() => void getFeedback()}>
              Get feedback
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" className="shrink-0 px-4" icon={<RotateCcw />} onClick={() => setFb(null)}>
              Try again
            </Button>
            <Button className="min-w-0 flex-1" iconRight={<ChevronRight />} onClick={() => onChange(save({ feedback: fb }), stage.i + 1)}>
              {last ? "Finish" : "Next question"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function Stars({ n }: { n: number }) {
  return (
    <span className="flex items-center gap-1" aria-label={`${n} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} aria-hidden className={cn("h-2 w-6 rounded-full", i <= n ? "bg-accent" : "bg-surface-3")} />
      ))}
    </span>
  );
}

function FeedbackCard({ fb }: { fb: InterviewFeedback }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-surface p-[18px] shadow-[inset_0_0_0_1.5px_var(--pv-info)]" aria-label="Feedback" data-testid="iv-feedback">
      <div className="flex items-center justify-between gap-2">
        <Stars n={fb.score} />
        <AiLabel />
      </div>
      {fb.strengths.length > 0 && (
        <div>
          <p className="text-[14px] font-semibold text-ink">What worked</p>
          <ul className="mt-1 space-y-1 text-[15px] leading-[22px] text-ink-2">
            {fb.strengths.map((s) => (
              <li key={s} className="flex gap-2">
                <Check aria-hidden className="mt-1 size-4 shrink-0 text-accent" /> {s}
              </li>
            ))}
          </ul>
        </div>
      )}
      {fb.improve.length > 0 && (
        <div>
          <p className="text-[14px] font-semibold text-ink">Make it stronger</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[15px] leading-[22px] text-ink-2">
            {fb.improve.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      {fb.tip && (
        <Cue tone="info" icon={<Volume2 aria-hidden />}>
          {fb.tip}
        </Cue>
      )}
    </section>
  );
}

function Summary({ turns, onAgain }: { turns: Turn[]; onAgain: () => void }) {
  const scored = turns.filter((t) => t.feedback);
  const avg = scored.length ? Math.round((scored.reduce((n, t) => n + t.feedback!.score, 0) / scored.length) * 10) / 10 : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-lg bg-surface p-[18px] shadow-1">
        <h2 className="text-[22px] font-bold leading-7 text-ink">Practice done</h2>
        <p className="mt-1 text-[15px] leading-[22px] text-ink-3">
          {avg !== null ? `Average ${avg} out of 5 across ${scored.length} answer${scored.length === 1 ? "" : "s"}.` : "You skipped every question. Try answering out loud next time: it’s the best practice."}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-line rounded-lg bg-surface shadow-1">
        {turns.map((t) => (
          <li key={t.q} className="flex items-start gap-3 px-4 py-3">
            <span className="min-w-0 flex-1 text-[15px] leading-[22px] text-ink">{t.q}</span>
            {t.feedback ? <Stars n={t.feedback.score} /> : <span className="text-[13px] text-ink-3">Skipped</span>}
          </li>
        ))}
      </ul>
      <Button block icon={<RotateCcw />} onClick={onAgain}>
        Practise again
      </Button>
    </div>
  );
}
