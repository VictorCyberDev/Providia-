"use client";
import { useState, type ReactNode } from "react";
import { Building2, GraduationCap, Stamp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextArea, TextField } from "@/components/ui/Field";
import { Switch } from "@/components/ui/Switch";
import { Cue, SubHeader } from "@/components/workspace/ui";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import type { LetterDetails, LetterDraft } from "@/lib/store";
import { defaultDetails, splitLines, updateLetter } from "./model";

/* ---------------- Letter details: university, recipient and addresses ---------------- */

export function DetailsStep({ letter, opp, back }: { letter: LetterDraft; opp?: { provider: string; title: string } | null; back: string }) {
  const [d, setD] = useState<LetterDetails>(() => defaultDetails(letter, opp));
  const set = (patch: Partial<LetterDetails>) => setD((x) => ({ ...x, ...patch }));
  const canNext = d.recipient.trim().length > 1 && (!d.inUniversity || d.university.trim().length > 1);

  const save = (stage: LetterDraft["stage"]) =>
    updateLetter(letter.id, (l) => ({
      ...l,
      details: {
        ...d,
        university: d.university.trim(),
        department: d.department.trim(),
        universityAddress: d.universityAddress.trim(),
        recipient: d.recipient.trim(),
        recipientAddress: d.recipientAddress.trim(),
      },
      stage,
      step: stage === "questions" ? (l.step ?? 0) : l.step,
    }));

  return (
    <div className="mx-auto max-w-xl">
      <SubHeader
        title="Recommendation letter"
        subtitle="Letter details"
        back={back}
        right={
          <Button variant="text" size="sm" onClick={() => save("template")}>
            Previous
          </Button>
        }
      />
      <form
        className="flex flex-col gap-8"
        onSubmit={(e) => {
          e.preventDefault();
          if (canNext) save("questions");
        }}
      >
        <div>
          <h2 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink">Make it a proper letter</h2>
          <p className="mt-2 text-[16px] leading-[23px] text-ink-3">We lay it out like a formal letter: your referee’s institution at the top, then the date and who it’s addressed to.</p>
        </div>

        <section className="flex flex-col gap-4" aria-labelledby="from-h">
          <h3 id="from-h" className="text-[17px] font-[650] text-ink">
            From
          </h3>
          <div role="radiogroup" aria-label="Are you at a university?" className="grid grid-cols-2 gap-2">
            {[
              { v: true, label: "At university", icon: <GraduationCap /> },
              { v: false, label: "Not at uni", icon: <Building2 /> },
            ].map((o) => (
              <button
                key={String(o.v)}
                type="button"
                role="radio"
                aria-checked={d.inUniversity === o.v}
                onClick={() => (haptic("select"), set({ inUniversity: o.v }))}
                className={cn(
                  "pv-press flex min-h-12 items-center gap-2.5 rounded-md bg-surface px-3.5 text-left text-[15px] font-semibold shadow-1 transition-shadow duration-150 [&_svg]:size-[18px] [&_svg]:shrink-0",
                  d.inUniversity === o.v ? "text-ink shadow-[inset_0_0_0_2px_var(--pv-accent)]" : "text-ink-2",
                )}
              >
                {o.icon}
                {o.label}
              </button>
            ))}
          </div>
          <TextField
            label={d.inUniversity ? "Your university" : "Your referee’s school or organisation (optional)"}
            value={d.university}
            onChange={(e) => set({ university: e.target.value })}
            placeholder={d.inUniversity ? "e.g. Sample State University" : "e.g. Sample Secondary School"}
            autoComplete="organization"
          />
          <TextField
            label={d.inUniversity ? "Your referee’s department (optional)" : "Department or office (optional)"}
            value={d.department}
            onChange={(e) => set({ department: e.target.value })}
            placeholder="e.g. Department of Electrical Engineering"
          />
          <TextArea
            label="Its address (optional)"
            value={d.universityAddress}
            onChange={(e) => set({ universityAddress: e.target.value })}
            placeholder={"e.g. PMB 1234\nSample City, Sample State"}
            hint="Copy it from the official website or a past letter. One line per row."
            className="min-h-24"
          />
        </section>

        <section className="flex flex-col gap-4" aria-labelledby="to-h">
          <h3 id="to-h" className="text-[17px] font-[650] text-ink">
            To
          </h3>
          <TextField
            label="School or scholarship you’re applying to"
            value={d.recipient}
            onChange={(e) => set({ recipient: e.target.value })}
            placeholder="e.g. Delta Futures Engineering Scholarship"
          />
          <TextArea
            label="Their address (optional)"
            value={d.recipientAddress}
            onChange={(e) => set({ recipientAddress: e.target.value })}
            placeholder={"e.g. The Selection Committee\n12 Sample Road, Sample City"}
            hint="It’s usually on the official scholarship page."
            className="min-h-24"
          />
        </section>

        <div className="overflow-hidden rounded-lg bg-surface shadow-1">
          <Switch
            checked={d.blankLetterhead}
            onChange={(v) => set({ blankLetterhead: v })}
            label="Leave space for official letterhead"
            description="Your referee prints it on their institution’s letterhead paper, so we leave the top of the page blank."
          />
        </div>

        <Button type="submit" block disabled={!canNext}>
          Continue
        </Button>
      </form>
    </div>
  );
}

/* ---------------- The letter, laid out as a formal document ---------------- */

const fmtLetterDate = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/**
 * Formal letter frame around the editable body: institution block (typed by the student, never a
 * copied logo or crest), date, recipient block and subject line. Used on screen and for printing.
 */
export function LetterDocument({
  details,
  studentName,
  date,
  children,
  className,
}: {
  details?: LetterDetails;
  studentName: string;
  date: number;
  children: ReactNode;
  className?: string;
}) {
  const d = details;
  const addr = d ? splitLines(d.universityAddress) : [];
  const toAddr = d ? splitLines(d.recipientAddress) : [];
  const hasHead = d && !d.blankLetterhead && (d.university || d.department || addr.length > 0);

  return (
    <article className={cn("pv-paper font-serif text-ink", className)}>
      {d?.blankLetterhead ? (
        <div className="pv-letterhead-space mb-8 grid h-24 place-items-center rounded-md border border-dashed border-line-strong text-center font-sans text-[13px] leading-5 text-ink-3 print:border-0 print:text-transparent">
          <span className="flex items-center gap-2">
            <Stamp aria-hidden className="size-4" strokeWidth={1.8} />
            Your referee’s official letterhead goes here
          </span>
        </div>
      ) : hasHead ? (
        <header className="mb-8 border-b border-ink/70 pb-4 text-center">
          {d.university && <p className="text-[19px] font-semibold uppercase leading-6 tracking-[0.06em]">{d.university}</p>}
          {d.department && <p className="mt-1 text-[15px] leading-5">{d.department}</p>}
          {addr.length > 0 && <p className="mt-1 text-[13px] leading-[18px] text-ink-2">{addr.join(" · ")}</p>}
        </header>
      ) : null}

      <p className="text-right text-[15px] leading-6">{fmtLetterDate(date)}</p>

      {d?.recipient && (
        <address className="mt-6 text-[15px] not-italic leading-6">
          <span className="block">The Selection Committee</span>
          <span className="block">{d.recipient}</span>
          {toAddr.map((l) => (
            <span key={l} className="block">
              {l}
            </span>
          ))}
        </address>
      )}

      <p className="mt-6 text-[15px] font-semibold leading-6">
        Re: Letter of recommendation for {studentName}
        {d?.recipient ? ` · ${d.recipient}` : ""}
      </p>

      <div className="mt-5">{children}</div>
    </article>
  );
}

export function LetterheadCue() {
  return (
    <Cue tone="neutral" icon={<Stamp aria-hidden />}>
      The top of the letter is typed text, not your university’s logo or crest. For an official look, your referee prints it on their own letterhead paper or pastes it into their institution’s template.
    </Cue>
  );
}
