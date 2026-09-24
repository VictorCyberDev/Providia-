"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Chip } from "@/components/ui/Segmented";
import { DEADLINE_OPTS, EMPTY_FILTERS, FIELD_OPTS, FUNDING_OPTS, LEVEL_OPTS, type Filters } from "./filters";

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/**
 * Filters sheet (Opportunities 7.2): keeps the feed in context (n20) and shows a
 * live count in the button. Changes apply only when the button is tapped.
 */
export function FiltersSheet({
  open,
  initial,
  countFor,
  onApply,
  onClose,
}: {
  open: boolean;
  initial: Filters;
  countFor: (f: Filters) => number;
  onApply: (f: Filters) => void;
  onClose: () => void;
}) {
  // The sheet is keyed by its opening, so the draft starts from the applied filters each time.
  const [draft, setDraft] = useState<Filters>(initial);
  const n = countFor(draft);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filters"
      footer={
        <Button block onClick={() => onApply(draft)} disabled={n === 0}>
          {n === 0 ? "No scholarships match" : `Show ${n} ${n === 1 ? "scholarship" : "scholarships"}`}
        </Button>
      }
    >
      <div className="-mt-1 mb-2 flex justify-end">
        <button type="button" onClick={() => setDraft(EMPTY_FILTERS)} className="h-10 px-2 text-[15px] font-semibold text-accent-soft-ink hover:underline">
          Reset
        </button>
      </div>
      <div className="flex flex-col gap-5">
        <Group label="Level">
          {LEVEL_OPTS.map((o) => (
            <Chip key={o.value} active={draft.levels.includes(o.value)} onClick={() => setDraft((d) => ({ ...d, levels: toggle(d.levels, o.value) }))}>
              {o.label}
            </Chip>
          ))}
        </Group>
        <Group label="Field">
          {FIELD_OPTS.map((o) => (
            <Chip key={o.value} active={draft.fields.includes(o.value)} onClick={() => setDraft((d) => ({ ...d, fields: toggle(d.fields, o.value) }))}>
              {o.label}
            </Chip>
          ))}
          <Chip active={draft.fields.length === 0} onClick={() => setDraft((d) => ({ ...d, fields: [] }))}>
            Any
          </Chip>
        </Group>
        <Group label="Funding">
          {FUNDING_OPTS.map((o) => (
            <Chip key={o.value} active={draft.funding.includes(o.value)} onClick={() => setDraft((d) => ({ ...d, funding: toggle(d.funding, o.value) }))}>
              {o.label}
            </Chip>
          ))}
        </Group>
        <Group label="Deadline">
          {DEADLINE_OPTS.map((o) => (
            <Chip key={o.value} active={draft.deadline === o.value} onClick={() => setDraft((d) => ({ ...d, deadline: o.value }))}>
              {o.label}
            </Chip>
          ))}
        </Group>
      </div>
    </Sheet>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2.5 text-[14px] font-[650] text-ink-3">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}
