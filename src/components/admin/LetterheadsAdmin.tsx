"use client";
import { useState } from "react";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SampleTag } from "@/components/ui/Badge";
import { TextArea, TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { Crest, OfficialLetterhead } from "@/components/letters/Letterhead";
import { countryName } from "@/data";
import type { Letterhead, LetterheadLayout } from "@/data/letterheads";
import { cn } from "@/lib/cn";
import { removeLetterhead, saveLetterhead, useLetterheadRequests, useLetterheads } from "@/lib/letterheads";
import { uid, useHydrated } from "@/lib/store";
import { Panel } from "./Panel";

const blank = (): Letterhead => ({
  id: uid("lh"),
  institution: "",
  shortName: "",
  country: "NG",
  motto: "",
  addressLines: [],
  phone: "",
  email: "",
  website: "",
  colors: { primary: "#0b3d2e", accent: "#b8892b" },
  crest: { kind: "shield", monogram: "" },
  layout: "centered",
  source: "",
  updatedAt: new Date().toISOString().slice(0, 10),
  sample: false,
  stationeryAuthorization: "not-documented",
});

const LAYOUTS: Array<{ id: LetterheadLayout; label: string }> = [
  { id: "centered", label: "Centred" },
  { id: "left", label: "Crest left" },
  { id: "band", label: "Colour band" },
];

/** Admin › Letterheads: the official letterhead library students' letters are set on. */
export function LetterheadsAdmin() {
  const hydrated = useHydrated();
  const library = useLetterheads({ admin: true });
  const requests = useLetterheadRequests();
  const [draft, setDraft] = useState<Letterhead | null>(null);
  const [address, setAddress] = useState("");
  const [preview, setPreview] = useState<string | null>(null);

  const start = (name = "") => {
    const b = blank();
    setDraft({ ...b, institution: name, shortName: name.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).join("").slice(0, 4) });
    setAddress("");
    requestAnimationFrame(() => document.getElementById("lh-form")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const set = (patch: Partial<Letterhead>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const monogram = draft && draft.crest.kind !== "image" ? draft.crest.monogram : "";
  const withAddr = draft ? { ...draft, addressLines: address.split("\n").map((x) => x.trim()).filter(Boolean) } : null;
  const international = Boolean(draft && draft.country !== "NG");
  const permissionReviewed = !international || Boolean(
    draft?.stationeryAuthorization === "approved" &&
    /^https:\/\//.test(draft?.authorizationEvidenceUrl ?? "") &&
    draft?.authorizationReviewedBy?.trim() &&
    /^\d{4}-\d{2}-\d{2}$/.test(draft?.authorizationReviewedAt ?? "")
  );
  const valid = Boolean(draft && draft.institution.trim().length > 2 && draft.source.trim() && withAddr && withAddr.addressLines.length > 0 && permissionReviewed);

  const onCrest = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(file.type) || file.size > 400_000) {
      toast("Use a PNG, JPG, WebP or SVG under 400 KB.", { tone: "error" });
      return;
    }
    const r = new FileReader();
    r.onload = () => set({ crest: { kind: "image", src: String(r.result) } });
    r.readAsDataURL(file);
  };

  const custom = library.filter((l) => !l.sample);
  const samples = library.filter((l) => l.sample);
  const shown = preview ? library.find((l) => l.id === preview) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Letterheads</h1>
        <p className="mt-1 text-[15px] text-ink-3">{hydrated ? `${library.length} official letterheads · ${requests.length} requested` : "Official letterhead library"}</p>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel
          id="library"
          title="Library"
          meta="Students pick their university and the letter is set on its letterhead. Add each one from the institution’s official source."
          action={
            <Button size="sm" icon={<Plus />} onClick={() => start()}>
              Add letterhead
            </Button>
          }
        >
          <ul className="flex flex-col divide-y divide-line">
            {[...custom, ...samples].map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-3">
                <Crest crest={l.crest} fallback={l.shortName} primary={l.colors.primary} accent={l.colors.accent} size={36} />
                <button type="button" onClick={() => setPreview(l.id === preview ? null : l.id)} className="min-w-0 flex-1 text-left" aria-expanded={l.id === preview}>
                  <span className="block truncate text-[15px] font-semibold text-ink">{l.institution}</span>
                  <span className="block text-[12px] text-ink-3">
                    {countryName(l.country)} · {LAYOUTS.find((x) => x.id === l.layout)?.label} · Source: {l.source} · Updated {l.updatedAt}
                  </span>
                </button>
                {l.sample ? (
                  <SampleTag />
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 />}
                    aria-label={`Remove ${l.institution}`}
                    onClick={async () => {
                      const ok = await removeLetterhead(l.id);
                      toast(ok ? `${l.institution} removed.` : "Couldn’t remove it. Check your connection and try again.", { tone: ok ? "info" : "error" });
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
          {shown && (
            <div className="pv-paper rounded-md p-5 font-serif shadow-[inset_0_0_0_1px_var(--pv-line)]" data-testid="letterhead-preview">
              <OfficialLetterhead lh={shown} department="Department of Sample Studies" />
            </div>
          )}
        </Panel>

        <Panel id="requests" title="Requested by students" meta="Universities students typed that aren’t in the library yet. Most asked first.">
          {requests.length === 0 ? (
            <p className="text-[14px] text-ink-3">No requests yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {[...requests]
                .sort((a, b) => b.count - a.count)
                .map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-ink">{r.name}</span>
                      <span className="tabular block text-[12px] text-ink-3">
                        {r.count} request{r.count === 1 ? "" : "s"}
                      </span>
                    </span>
                    <Button size="sm" variant="soft" onClick={() => start(r.name)}>
                      Add
                    </Button>
                  </li>
                ))}
            </ul>
          )}
        </Panel>
      </div>

      {draft && withAddr && (
        <Panel id="lh-form" title="New letterhead" meta="Copy every detail exactly from the institution’s official letterhead.">
          <div className="grid gap-6 lg:grid-cols-2">
            <form
              className="flex flex-col gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!valid) return;
                const ok = await saveLetterhead({ ...withAddr, shortName: withAddr.shortName || withAddr.institution.slice(0, 3).toUpperCase() });
                if (!ok) {
                  toast("Couldn’t save it. Check your connection and try again.", { tone: "error" });
                  return;
                }
                toast(`${withAddr.institution} added to the library.`);
                setDraft(null);
              }}
            >
              <TextField label="Institution name" value={draft.institution} onChange={(e) => set({ institution: e.target.value })} />
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Short name" value={draft.shortName} onChange={(e) => set({ shortName: e.target.value.toUpperCase().slice(0, 6) })} />
                <TextField label="Country code" value={draft.country} onChange={(e) => set({ country: e.target.value.toUpperCase().slice(0, 2) })} />
              </div>
              <TextField label="Motto (optional)" value={draft.motto ?? ""} onChange={(e) => set({ motto: e.target.value })} />
              <TextArea label="Address" value={address} onChange={(e) => setAddress(e.target.value)} hint="One line per row." className="min-h-20" />
              <div className="grid gap-3 sm:grid-cols-3">
                <TextField label="Phone (optional)" value={draft.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
                <TextField label="Email (optional)" value={draft.email ?? ""} onChange={(e) => set({ email: e.target.value })} />
                <TextField label="Website (optional)" value={draft.website ?? ""} onChange={(e) => set({ website: e.target.value })} />
              </div>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-[15px] font-semibold text-ink">Crest</legend>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-sm bg-surface-2 px-4 text-[15px] font-semibold text-ink hover:bg-surface-3">
                    <ImagePlus aria-hidden className="size-4" />
                    Upload crest image
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => onCrest(e.target.files?.[0])} />
                  </label>
                  <span className="text-[13px] text-ink-3">or draw one:</span>
                  {(["shield", "seal", "book"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={draft.crest.kind === k}
                      onClick={() => set({ crest: { kind: k, monogram: monogram || draft.shortName } })}
                      className={cn("rounded-sm p-1", draft.crest.kind === k && "shadow-[inset_0_0_0_2px_var(--pv-accent)]")}
                      aria-label={`${k} crest`}
                    >
                      <Crest crest={{ kind: k, monogram: monogram || draft.shortName || "U" }} primary={draft.colors.primary} accent={draft.colors.accent} size={32} />
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-2 rounded-sm bg-surface-2 px-3 py-2 text-[14px] font-medium text-ink">
                  Main colour
                  <input type="color" value={draft.colors.primary} onChange={(e) => set({ colors: { ...draft.colors, primary: e.target.value } })} className="h-8 w-12 cursor-pointer rounded bg-transparent" />
                </label>
                <label className="flex items-center justify-between gap-2 rounded-sm bg-surface-2 px-3 py-2 text-[14px] font-medium text-ink">
                  Accent
                  <input type="color" value={draft.colors.accent} onChange={(e) => set({ colors: { ...draft.colors, accent: e.target.value } })} className="h-8 w-12 cursor-pointer rounded bg-transparent" />
                </label>
              </div>
              <div role="radiogroup" aria-label="Layout" className="flex flex-wrap gap-2">
                {LAYOUTS.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    role="radio"
                    aria-checked={draft.layout === x.id}
                    onClick={() => set({ layout: x.id })}
                    className={cn(
                      "h-10 rounded-sm px-4 text-[14px] font-semibold",
                      draft.layout === x.id ? "bg-ink text-bg" : "text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line-strong)]",
                    )}
                  >
                    {x.label}
                  </button>
                ))}
              </div>
              <TextField label="Source" value={draft.source} onChange={(e) => set({ source: e.target.value })} placeholder="e.g. Registry office, official website" hint="Where this letterhead came from." />
               {international && (
                 <fieldset className="rounded-lg border border-line bg-surface-2 p-4">
                   <legend className="px-1 text-sm font-bold">International stationery authorization</legend>
                   <p className="mb-4 text-sm leading-6 text-ink-2">
                     University names, public crests and brand guidelines are NOT authorization to create official correspondence.
                     Only publish a university-issued design after verifying an explicit written grant permitting Providia to reproduce it.
                   </p>
                   <label className="mb-4 flex items-start gap-3 text-sm font-semibold text-ink">
                     <input
                       type="checkbox"
                       checked={draft.stationeryAuthorization === "approved"}
                       onChange={(e) => set({ stationeryAuthorization: e.target.checked ? "approved" : "not-documented" })}
                       className="mt-1 size-4"
                     />
                     I have reviewed a written grant allowing Providia to reproduce this university's official stationery.
                   </label>
                   <div className="flex flex-col gap-3">
                     <TextField
                       label="Written authorization evidence URL (HTTPS)"
                       value={draft.authorizationEvidenceUrl ?? ""}
                       onChange={(e) => set({ authorizationEvidenceUrl: e.target.value })}
                       placeholder="https://.../authorized-grant"
                       hint="A public university logo or marketing guide alone is not a permission grant."
                     />
                     <TextField
                       label="Reviewer"
                       value={draft.authorizationReviewedBy ?? ""}
                       onChange={(e) => set({ authorizationReviewedBy: e.target.value })}
                       placeholder="Name of staff reviewer"
                     />
                     <TextField
                       label="Review date (YYYY-MM-DD)"
                       value={draft.authorizationReviewedAt ?? ""}
                       onChange={(e) => set({ authorizationReviewedAt: e.target.value })}
                       placeholder="YYYY-MM-DD"
                     />
                   </div>
                 </fieldset>
               )}
              <div className="flex gap-2">
                <Button type="submit" size="md" disabled={!valid}>
                  Save to library
                </Button>
                <Button type="button" size="md" variant="ghost" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
              </div>
            </form>
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-ink-3">Preview</span>
              <div className="pv-paper rounded-md p-5 font-serif shadow-1">
                <OfficialLetterhead lh={{ ...withAddr, institution: withAddr.institution || "Institution name" }} department="Department of Sample Studies" />
                <div className="space-y-2" aria-hidden>
                  <div className="h-2 w-[90%] rounded bg-surface-2" />
                  <div className="h-2 w-[75%] rounded bg-surface-2" />
                  <div className="h-2 w-[82%] rounded bg-surface-2" />
                </div>
              </div>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
