import Link from "next/link";
import type { PersonalEdition } from "@/domain/today/personal";

/** Presentational and framework-neutral: used by the server page (signed in) and by the local-only client component. */
export function PersonalView({ edition }: { edition: PersonalEdition }) {
  return (
    <div className="flex flex-col gap-8">
      {edition.nothingToday && (
        <p role="note" className="rounded-lg bg-surface p-4 text-[16px] leading-[24px] text-ink-2 shadow-1">
          Nothing new for you today, and that is a normal day. Your saved listings have no recorded change and no deadline in the next two weeks, and nothing newly verified matches what you told us.
        </p>
      )}
      {edition.sections.map((s) => (
        <section key={s.id} aria-labelledby={`p-${s.id}`} className="flex flex-col gap-3">
          <h2 id={`p-${s.id}`} className="text-[22px] font-bold leading-[28px] tracking-[-0.02em] text-ink">{s.heading}</h2>
          {s.items.length === 0 ? (
            <p className="text-[15px] leading-[22px] text-ink-3">{s.emptyText}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {s.items.map((i) => (
                <li key={i.id} className="rounded-lg bg-surface p-4 shadow-1">
                  <p className="text-[17px] font-semibold leading-[24px] text-ink">{i.href ? <Link href={i.href} className="hover:underline">{i.title}</Link> : i.title}</p>
                  <p className="mt-1 text-[15px] leading-[22px] text-ink-2">{i.detail}</p>
                  <ul className="mt-2 flex flex-col gap-0.5 text-[13px] leading-[19px] text-ink-3">{i.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {edition.missing.length > 0 && (
        <section aria-labelledby="p-missing" className="flex flex-col gap-2">
          <h2 id="p-missing" className="text-[18px] font-bold text-ink">To make this better</h2>
          <ul className="flex flex-col gap-1 text-[15px] leading-[22px] text-ink-2">{edition.missing.map((m) => <li key={m}>{m}</li>)}</ul>
          <p className="text-[14px]"><Link href="/app/me" className="text-accent-soft-ink underline underline-offset-2">Open your profile</Link></p>
        </section>
      )}
    </div>
  );
}
