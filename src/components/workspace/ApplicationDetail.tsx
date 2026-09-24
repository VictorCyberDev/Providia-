"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronRight, ExternalLink, FileQuestion, Info, Sparkles, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SampleTag } from "@/components/ui/Badge";
import { Sheet } from "@/components/ui/Sheet";
import { Skeleton, StateView } from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { useHydrated, useStore, type State } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";
import { ws } from "./actions";
import { adviceFor, daysLeftOf, fmtDay, fmtIsoDay, oppFor, readiness, requirementStates, type ReqState } from "./model";
import { RequirementSheet } from "./RequirementSheet";
import { SubmittedView } from "./SubmittedView";
import { Cue, ReadinessRing, SectionLabel, StatusDot, SubHeader } from "./ui";

const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selLetters = (s: State) => s.letters;
const selProfile = (s: State) => s.profile;

export function ApplicationDetail({ id }: { id: string }) {
  const hydrated = useHydrated();
  const apps = useStore(selApps);
  const vault = useStore(selVault);
  const letters = useStore(selLetters);
  const profile = useStore(selProfile);
  const online = useOnline();
  const app = apps.find((a) => a.id === id);
  const opp = useMemo(() => (app ? oppFor(app.oppId) : null), [app]);
  const states = useMemo(() => (app && opp ? requirementStates(app, opp, vault, letters, profile) : []), [app, opp, vault, letters, profile]);
  const [sheet, setSheet] = useState<ReqState | null>(null);
  const [portal, setPortal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [celebrate, setCelebrate] = useState(false);

  if (!hydrated) return <DetailSkeleton />;
  if (!app || !opp)
    return (
      <div className="mx-auto max-w-2xl">
        <SubHeader title="Application" back="/app/applications" />
        <StateView
          icon={<FileQuestion />}
          title="We couldn’t find this application"
          body="It may have been removed on this device. Your other applications are safe."
          action={<Button href="/app/applications">Back to Applications</Button>}
        />
      </div>
    );

  if (celebrate) return <SubmittedView appId={app.id} onDone={() => setCelebrate(false)} />;

  const days = daysLeftOf(opp.deadline);
  const r = readiness(states);
  const submitted = app.status === "submitted" || app.status === "decision";
  const docsTotal = states.length;
  const subtitle = opp.deadline ? `Closes ${fmtIsoDay(opp.deadline)} · ${days !== null && days >= 0 ? `${days} day${days === 1 ? "" : "s"}` : "closed"}` : "Deadline on the official page";
  const pct = submitted ? 1 : r.pct;
  const openSheet = (s: ReqState) => setSheet(s);

  return (
    <div className="mx-auto max-w-2xl">
      <SubHeader title={opp.shortTitle} subtitle={subtitle} back="/app/applications" />

      <div className="flex flex-col gap-[18px] lg:grid lg:grid-cols-[1fr] lg:gap-6">
        {!online && (
          <p role="status" className="flex items-center gap-2 rounded-[14px] bg-surface-2 px-3.5 py-3 text-[14px] leading-5 text-ink-2">
            <WifiOff aria-hidden className="size-4 shrink-0" /> You’re offline. Changes save on this device.
          </p>
        )}

        <section className="flex items-center gap-4 rounded-[24px] bg-surface p-[18px] shadow-1" aria-label="Readiness">
          <ReadinessRing pct={opp.missing ? null : pct} label="Ready" />
          <div className="min-w-0">
            <p className="text-[19px] font-bold tracking-[-0.02em] text-ink">
              {submitted ? "Submitted" : opp.missing ? "Requirements not loaded" : `You’re ${Math.round(pct * 100)}% ready`}
            </p>
            <p className="mt-1 text-[14px] leading-5 text-ink-3">
              {submitted
                ? `You confirmed it on ${app.submittedAt ? fmtDay(app.submittedAt) : "the official portal"}. Decisions usually take about 6 weeks.`
                : opp.missing
                  ? "This sample listing’s requirements aren’t in the demo data yet. Check the official page."
                  : adviceFor(states, days)}
            </p>
          </div>
        </section>

        {states.length > 0 && (
          <section className="space-y-2" aria-labelledby="req-h">
            <SectionLabel id="req-h">Requirements vs your Vault</SectionLabel>
            <ul className="overflow-hidden rounded-lg bg-surface shadow-1">
              {states.map((s, i) => (
                <RequirementRow key={s.req.doc} s={s} appId={app.id} first={i === 0} onOpen={() => openSheet(s)} />
              ))}
            </ul>
            <p className="flex items-center gap-2 px-1 text-[13px] leading-5 text-ink-3">
              <SampleTag /> Requirements come from the sample listing. Always confirm on the official page.
            </p>
          </section>
        )}

        {!submitted && states.some((s) => s.kind === "statement") && (
          <Link
            href={`/app/applications/${app.id}/statement`}
            className="pv-ai-card flex items-center gap-3.5 rounded-lg p-[18px] shadow-1 transition-transform duration-100 active:scale-[0.98]"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-[var(--pv-ai-mint-bg)] text-[var(--pv-ai-mint)]">
              <Sparkles aria-hidden className="size-[22px]" strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-[650]">Improve my personal statement</span>
              <span className="block text-[13px] leading-[18px] text-[var(--pv-ai-sub)]">AI asks 3 questions, then drafts. You review.</span>
            </span>
            <ChevronRight aria-hidden className="size-[18px] shrink-0" />
          </Link>
        )}

        <section className="space-y-2" aria-labelledby="track-h">
          <SectionLabel id="track-h">Submission tracker</SectionLabel>
          <ol className="rounded-lg bg-surface p-4 shadow-1">
            <Step done title="Saved" sub={fmtDay(app.createdAt)} />
            <Step done={r.done === docsTotal && docsTotal > 0} title="Documents ready" sub={docsTotal ? `${r.done} of ${docsTotal}` : "Check the official page"} />
            <Step done={submitted} title="Submitted on official portal" sub={submitted && app.submittedAt ? `You confirmed · ${fmtDay(app.submittedAt)}` : "You confirm"} />
            <Step done={app.status === "decision"} title="Decision" sub="Usually ~6 weeks" last />
          </ol>
        </section>

        {submitted ? (
          <div className="flex flex-col items-center gap-2 pb-2">
            <Button variant="secondary" block href="/app/applications">
              Back to Applications
            </Button>
            <Button
              variant="text"
              size="md"
              onClick={() => {
                ws.undoSubmitted(app.id);
                toast("Moved back to in progress.", { tone: "info" });
              }}
            >
              I haven’t submitted it yet
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 pb-2">
            <Button block icon={<ExternalLink />} onClick={() => setPortal(true)} disabled={days !== null && days < 0}>
              Open official portal to submit
            </Button>
            <Button variant="text" size="md" block onClick={() => setConfirm(true)}>
              I submitted it on the official portal
            </Button>
            <p className="px-2 text-center text-[13px] leading-5 text-ink-3">Providia never submits for you. You submit on the official portal, then confirm here.</p>
          </div>
        )}
      </div>

      <RequirementSheet state={sheet} app={app} onClose={() => setSheet(null)} />

      <Sheet
        open={portal}
        onClose={() => setPortal(false)}
        title="You’re leaving Providia"
        description={`The official portal is run by ${opp.provider}. You submit there, then come back and confirm here.`}
        footer={
          <div className="flex flex-col gap-2">
            <a
              href={opp.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setPortal(false)}
              className="inline-flex h-[54px] items-center justify-center gap-2.5 rounded-md bg-accent px-[22px] text-[17px] font-semibold text-accent-ink shadow-accent transition-transform active:scale-[0.97]"
            >
              <ExternalLink aria-hidden className="size-5" /> Open official page
            </a>
            <Button variant="secondary" block onClick={() => setPortal(false)}>
              Stay here
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-md bg-surface-2 px-3.5 py-3">
            <span className="min-w-0 flex-1 truncate font-mono text-[14px] text-ink-2">{opp.officialUrl.replace(/^https?:\/\//, "")}</span>
            <SampleTag />
          </div>
          <Cue tone="info" icon={<Info aria-hidden />}>
            Demo: this is a fictional example.org address. On the real portal, check the address matches the provider before you enter anything.
          </Cue>
        </div>
      </Sheet>

      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Did you submit on the official portal?"
        description="Only confirm once the portal shows your application as submitted. We’ll stop deadline reminders for this one."
        footer={
          <div className="flex flex-col gap-2">
            <Button
              block
              onClick={() => {
                ws.markSubmitted(app.id);
                setConfirm(false);
                setCelebrate(true);
              }}
            >
              Yes, I submitted it
            </Button>
            <Button variant="secondary" block onClick={() => setConfirm(false)}>
              Not yet
            </Button>
          </div>
        }
      >
        {r.done < r.total && (
          <Cue tone="warning" icon={<Info aria-hidden />}>
            Your checklist shows {r.total - r.done} item{r.total - r.done === 1 ? "" : "s"} not ready. That’s fine if the portal accepted your application.
          </Cue>
        )}
      </Sheet>
    </div>
  );
}

function RequirementRow({ s, appId, first, onOpen }: { s: ReqState; appId: string; first: boolean; onOpen: () => void }) {
  const trailing = (() => {
    if (s.kind === "letter" && s.tone === "todo")
      return (
        <Button size="sm" variant="soft" href={`/app/letters/new?app=${appId}`}>
          Build
        </Button>
      );
    if (s.kind === "statement" && s.tone === "todo")
      return (
        <Button size="sm" variant="soft" href={`/app/applications/${appId}/statement`}>
          Start
        </Button>
      );
    if (s.kind === "vault" && s.tone === "todo" && s.vaultDoc)
      return (
        <Button
          size="sm"
          variant="soft"
          onClick={() => {
            ws.attach(appId, s.req.doc, s.vaultDoc!.id);
            toast(`${s.vaultDoc!.name} attached from your Vault.`);
          }}
        >
          Attach
        </Button>
      );
    if (s.kind === "vault" && s.tone === "todo")
      return (
        <Button size="sm" variant="soft" href={`/app/vault?add=${s.req.doc}&app=${appId}`}>
          Add
        </Button>
      );
    return null;
  })();

  const href = s.kind === "statement" ? `/app/applications/${appId}/statement` : s.kind === "letter" && s.letter ? `/app/letters/${s.letter.id}` : null;
  const body = (
    <>
      <StatusDot tone={s.tone} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="text-[16px] font-semibold text-ink">{s.label}</span>
        <span className={cn("text-[13px] leading-[18px]", s.tone === "todo" ? "text-warning" : "text-ink-3")}>{s.subtitle}</span>
      </span>
    </>
  );

  return (
    <li className={cn(!first && "border-t border-line")}>
      <div className="flex items-center gap-3.5 px-4 py-3.5">
        {trailing ? (
          <div className="flex min-w-0 flex-1 items-center gap-3.5">{body}</div>
        ) : href ? (
          <Link href={href} className="-my-2 flex min-h-11 min-w-0 flex-1 items-center gap-3.5 rounded-sm py-2">
            {body}
            <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
          </Link>
        ) : (
          <button type="button" onClick={onOpen} className="-my-2 flex min-h-11 min-w-0 flex-1 items-center gap-3.5 rounded-sm py-2" aria-label={`${s.label}: ${s.subtitle}. Options`}>
            {body}
            <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
          </button>
        )}
        {trailing}
      </div>
      {s.verify && (
        <div className="-mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 pb-3 pl-[58px] pr-4">
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[14px] font-medium text-ink">
            <input
              type="checkbox"
              className="size-5 accent-[var(--pv-accent)]"
              checked={s.verified}
              onChange={(e) => ws.setChecked(appId, `verify:${s.req.doc}`, e.target.checked)}
            />
            I’ve checked this
          </label>
          <span className="text-[13px] text-ink-3">Not confirmed by our editors yet</span>
        </div>
      )}
      {s.kind === "vault" && s.tone === "todo" && (
        <div className="-mt-2 pb-2 pl-[58px] pr-4">
          <button type="button" onClick={onOpen} className="min-h-11 text-[14px] font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
            More options
          </button>
        </div>
      )}
    </li>
  );
}

function Step({ done, title, sub, last }: { done: boolean; title: string; sub: string; last?: boolean }) {
  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center" aria-hidden>
        <span className={cn("mt-[3px] size-3.5 rounded-full", done ? "bg-accent" : "bg-surface-2 shadow-[inset_0_0_0_2px_var(--pv-ink-3)]")} />
        {!last && <span className={cn("min-h-[22px] w-0.5 flex-1", done ? "bg-accent" : "bg-surface-2")} />}
      </div>
      <div className={cn("flex flex-col", !last && "pb-3")}>
        <span className="text-[15px] font-semibold text-ink">
          {title}
          <span className="sr-only">{done ? " — done" : " — not yet"}</span>
        </span>
        <span className="text-[13px] text-ink-3">{sub}</span>
      </div>
    </li>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-[18px]" aria-busy="true" aria-label="Loading application">
      <Skeleton className="h-[60px] w-full rounded-none lg:h-16 lg:w-2/3 lg:rounded-md" />
      <Skeleton className="h-[108px] w-full rounded-[24px]" />
      <Skeleton className="h-[330px] w-full rounded-lg" />
      <Skeleton className="h-20 w-full rounded-lg" />
    </div>
  );
}
