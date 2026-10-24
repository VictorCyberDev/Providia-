"use client";
import Link from "next/link";
import { ChevronRight, FileSignature, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton, StateView } from "@/components/ui/States";
import { oppFor, whenLabel } from "@/components/workspace/model";
import { SubHeader } from "@/components/workspace/ui";
import { useHydrated, useStore, type LetterDraft, type State } from "@/lib/store";
import { FREE_LETTERS_PER_MONTH, lettersThisMonth, refereeShort, TEMPLATES } from "./model";

const selLetters = (s: State) => s.letters;
const selApps = (s: State) => s.applications;
const selTier = (s: State) => s.plan.tier;

/** Free plan: how many letters are left this month (nothing shown on Plus). */
function FreeLeft({ letters }: { letters: LetterDraft[] }) {
  const tier = useStore(selTier);
  if (tier === "plus") return null;
  const left = Math.max(0, FREE_LETTERS_PER_MONTH - lettersThisMonth(letters));
  return (
    <p className="text-center text-[13px] leading-[18px] text-ink-3">
      Free plan: {left} of {FREE_LETTERS_PER_MONTH} letters left this month.{" "}
      <Link href="/app/plan" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">
        Plus
      </Link>{" "}
      has no monthly limit on letters, and they can use your university’s official letterhead.
    </p>
  );
}

const statusOf = (l: LetterDraft) =>
  l.share && !l.share.revoked ? (l.share.status === "signed" ? "Signed" : l.share.status === "changes" ? "Referee asked for changes" : l.share.status === "opened" ? "Opened by referee" : "Shared · not opened yet") : l.text ? "Draft · not shared yet" : "Not finished";

export function LettersList() {
  const hydrated = useHydrated();
  const letters = useStore(selLetters);
  const apps = useStore(selApps);

  return (
    <div className="mx-auto max-w-2xl">
      <SubHeader title="Recommendation letters" subtitle="Drafts your referee edits and signs" back="/app/applications" />
      {!hydrated ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading letters">
          <Skeleton className="h-[72px] w-full rounded-lg" />
          <Skeleton className="h-[72px] w-full rounded-lg" />
        </div>
      ) : letters.length === 0 ? (
        <div className="rounded-lg bg-surface shadow-1">
          <StateView
            icon={<FileSignature />}
            tone="accent"
            title="No letters yet"
            body="Build a draft your referee can edit and sign. It saves them time, and you get a stronger letter."
            action={<Button href="/app/letters/new">Start a letter</Button>}
          />
          <div className="px-5 pb-5">
            <FreeLeft letters={letters} />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="overflow-hidden rounded-[20px] bg-surface shadow-1">
            {letters.map((l, i) => {
              const app = apps.find((a) => a.id === l.appId || a.letterIds.includes(l.id));
              return (
                <li key={l.id} className={i ? "border-t border-line" : ""}>
                  <Link href={`/app/letters/${l.id}`} className="flex min-h-[68px] items-center gap-3.5 px-4 py-3 hover:bg-surface-2">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-2 text-ink-2">
                      <FileSignature aria-hidden className="size-[19px]" strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-[560] text-ink">
                        {refereeShort(l)} · {TEMPLATES.find((t) => t.id === l.template)?.title}
                      </span>
                      <span className="block truncate text-[13px] leading-[18px] text-ink-3">
                        {statusOf(l)}
                        {app ? ` · ${oppFor(app.oppId).shortTitle}` : ""}
                        {l.updatedAt ? ` · ${whenLabel(l.updatedAt)}` : ""}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
          <Button block variant="secondary" icon={<Plus />} href="/app/letters/new">
            Start a new letter
          </Button>
          <FreeLeft letters={letters} />
        </div>
      )}
    </div>
  );
}
