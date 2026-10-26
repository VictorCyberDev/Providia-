import Link from "next/link";
import type { ActionView } from "@/lib/career/overview";
import { btn, Card, Chip } from "./ui";

function Why({ a }: { a: ActionView }) {
  return (
    <div>
      <p className="text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">Because</p>
      <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 text-[15px] leading-6 text-ink-2">
        {a.because.map((b) => <li key={b}>{b}</li>)}
      </ul>
    </div>
  );
}

/** The single next best action with its reasons, then the queue behind it. Every reason comes from the diagnosis and the skill graph. */
export function NextActionCard({ primary, queue }: { primary: ActionView; queue: ActionView[] }) {
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4 ring-1 ring-accent">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="accent">{primary.label}</Chip>
          {primary.skillName && <Chip>{primary.skillName}</Chip>}
        </div>
        <p className="text-[20px] font-[680] leading-[1.25] tracking-[-0.015em] text-ink">{primary.title}</p>
        <Why a={primary} />
        {primary.href && <p><Link href={primary.href} className={btn.primary}>{primary.kind === "apply" ? "Find opportunities" : primary.kind === "build_proof" ? "Start the work" : primary.kind === "assess" || primary.kind === "verify_claim" ? "Open the assessment" : "Open the course"}</Link></p>}
        {primary.alternatives.length > 0 && (
          <div>
            <p className="text-[14px] font-semibold text-ink">No course yet, but these tasks can produce evidence for this skill</p>
            <ul className="mt-2 flex flex-col gap-2">
              {primary.alternatives.map((t) => (
                <li key={t.id}><Link href={t.href} className="text-[15px] font-semibold text-accent underline-offset-4 hover:underline">{t.title}</Link> <span className="text-[13px] text-ink-3">({t.kind}, {t.effort}; can establish up to {t.upToLabel.toLowerCase()})</span></li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {queue.length > 0 && (
        <details className="rounded-lg bg-surface shadow-1">
          <summary className="flex min-h-12 cursor-pointer items-center px-5 text-[15px] font-semibold text-ink">After that: {queue.length} more step{queue.length === 1 ? "" : "s"}</summary>
          <ol className="flex flex-col gap-4 px-5 pb-5">
            {queue.map((a, i) => (
              <li key={`${a.kind}:${a.skill}`} className="flex flex-col gap-2 border-t border-line pt-4">
                <p className="text-[16px] font-semibold text-ink">{i + 2}. {a.title}</p>
                <Why a={a} />
                {a.href && <p><Link href={a.href} className={btn.quiet}>Open</Link></p>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
