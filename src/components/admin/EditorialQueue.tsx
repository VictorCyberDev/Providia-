"use client";
import { useId, useState } from "react";
import { Check, CircleDashed, ExternalLink } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { EDITORIAL, EDITORS, type EditorialItem } from "./data";

const GATES = [
  { key: "sources", label: "Sources verified" },
  { key: "facts", label: "Facts checked" },
  { key: "insight", label: "Insight added" },
] as const;

const STATUS: Record<EditorialItem["status"], { label: string; tone: Tone }> = {
  published: { label: "Published", tone: "success" },
  review: { label: "In review", tone: "info" },
  draft: { label: "Draft", tone: "neutral" },
  thin: { label: "Thin / duplicate", tone: "warning" },
  rejected: { label: "Rejected", tone: "neutral" },
};

function gatesDone(i: EditorialItem) {
  return Number(i.gates.sources) + Number(i.gates.facts) + Number(i.gates.insight) + Number(!!i.editor);
}

function Row({ item, onChange }: { item: EditorialItem; onChange: (next: EditorialItem) => void }) {
  const id = useId();
  const locked = item.status === "published" || item.status === "rejected";
  const done = gatesDone(item);
  const ready = done === 4;
  const hintId = `${id}-hint`;

  return (
    <li className="grid gap-3 py-4 first:pt-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,2.2fr)_180px_128px] lg:items-center lg:gap-4">
      <div className="min-w-0">
        <p className="text-[15px] font-semibold leading-5">{item.title}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Badge tone={STATUS[item.status].tone}>{STATUS[item.status].label}</Badge>
          <span className="tabular text-[12px] font-medium text-ink-3">{done} of 4 gates</span>
        </div>
      </div>

      <fieldset className="flex flex-wrap gap-x-4 gap-y-1" disabled={locked || item.status === "thin"}>
        <legend className="sr-only">Editorial gates for {item.title}</legend>
        {GATES.map((g) => {
          const checked = item.gates[g.key];
          return (
            <label key={g.key} className={cn("flex min-h-11 cursor-pointer items-center gap-2 text-[13px] font-medium", checked ? "text-ink" : "text-ink-3")}>
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => onChange({ ...item, gates: { ...item.gates, [g.key]: e.target.checked } })}
                className="size-5 shrink-0 cursor-pointer accent-[var(--pv-accent)] disabled:cursor-not-allowed"
              />
              {g.label}
            </label>
          );
        })}
      </fieldset>

      <div>
        <label htmlFor={`${id}-ed`} className="sr-only">
          Editor for {item.title}
        </label>
        <select
          id={`${id}-ed`}
          value={item.editor}
          disabled={locked || item.status === "thin"}
          onChange={(e) => onChange({ ...item, editor: e.target.value, status: e.target.value && item.status === "draft" ? "review" : item.status })}
          className="h-11 w-full rounded-sm border border-line bg-surface px-3 text-[14px] font-medium text-ink disabled:bg-surface-2 disabled:text-ink-3"
        >
          <option value="">Unassigned — name an editor</option>
          {EDITORS.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1 lg:items-end">
        {item.status === "published" ? (
          item.slug ? (
            <Button href={`/s/${item.slug}`} variant="ghost" size="sm" iconRight={<ExternalLink strokeWidth={1.8} aria-hidden />}>
              View
            </Button>
          ) : (
            <span className="text-[13px] text-ink-3">Live</span>
          )
        ) : item.status === "thin" ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onChange({ ...item, status: "rejected" });
              toast("Rejected. It won’t be published.");
            }}
          >
            Reject
          </Button>
        ) : item.status === "rejected" ? (
          <span className="text-[13px] text-ink-3">Not published</span>
        ) : (
          <>
            <Button
              size="sm"
              variant={ready ? "primary" : "secondary"}
              disabled={!ready}
              aria-describedby={ready ? undefined : hintId}
              icon={<Check strokeWidth={2} aria-hidden />}
              onClick={() => {
                onChange({ ...item, status: "published" });
                toast(`Published with ${item.editor} as the named editor.`);
              }}
            >
              Publish
            </Button>
            {!ready && (
              <span id={hintId} className="flex items-center gap-1 text-[12px] leading-4 text-ink-3 lg:text-right">
                <CircleDashed aria-hidden className="size-3.5 shrink-0" strokeWidth={1.8} />
                {4 - done} gate{4 - done === 1 ? "" : "s"} left
              </span>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** Note n31: AI-drafted articles cannot go live until all 4 gates are done and an editor is named. */
export function EditorialQueue() {
  const [items, setItems] = useState(EDITORIAL);
  const waiting = items.filter((i) => i.status === "review" || i.status === "draft" || i.status === "thin").length;
  return (
    <>
      <p className="text-[13px] leading-[18px] text-ink-3">
        <span className="tabular font-semibold text-ink-2">{waiting} awaiting</span> · oldest 2 days · Publish unlocks when every gate is ticked and an editor is named. Articles then carry
        “Researched with AI assistance and reviewed by [Editor name]”.
      </p>
      <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,2.2fr)_180px_128px] gap-4 border-b border-line pb-2 text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-3 lg:grid" aria-hidden>
        <span>Article</span>
        <span>Gates</span>
        <span>Editor</span>
        <span className="text-right">Status</span>
      </div>
      <ul className="-mt-2 [&>li+li]:border-t [&>li+li]:border-line">
        {items.map((it) => (
          <Row key={it.id} item={it} onChange={(next) => setItems((xs) => xs.map((x) => (x.id === next.id ? next : x)))} />
        ))}
      </ul>
    </>
  );
}
