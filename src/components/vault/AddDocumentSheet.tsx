"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, FileUp, Info } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { Sheet } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { Cue } from "@/components/workspace/ui";
import { oppFor } from "@/components/workspace/model";
import { DOC_TYPES } from "@/data";
import { useStore, type State } from "@/lib/store";
import { addDocument, formatSize, MAX_BYTES } from "./actions";
import { DocumentsConsent } from "./DocumentsConsent";
import { CoachUpsell } from "@/components/coach/shared";
import { track } from "@/lib/analytics";

const selDocConsent = (s: State) => s.consents.documents;
const selApps = (s: State) => s.applications;
const selVaultFull = (s: State) => s.plan.tier !== "plus" && s.vault.length >= FREE_VAULT_DOCS;

/** Free accounts keep up to 10 documents; Plus has no cap. */
export const FREE_VAULT_DOCS = 10;
const VAULT_TYPES = Object.entries(DOC_TYPES).filter(([, v]) => v.vault);

export function AddDocumentSheet({ open, onClose, initialType, forApp }: { open: boolean; onClose: () => void; initialType?: string | null; forApp?: string | null }) {
  const consent = useStore(selDocConsent);
  const apps = useStore(selApps);
  const full = useStore(selVaultFull);
  const [type, setType] = useState(initialType && DOC_TYPES[initialType]?.vault ? initialType : "waec");
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const app = forApp ? apps.find((a) => a.id === forApp) : null;

  useEffect(() => {
    if (!open) return;
    const t = initialType && DOC_TYPES[initialType]?.vault ? initialType : "waec";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the form each time the sheet opens
    setType(t);
    setName("");
    setFile(null);
    setError(null);
  }, [open, initialType]);

  const meta = DOC_TYPES[type];
  const label = meta?.label.replace("WAEC / NECO result", "WAEC result") ?? "Document";

  const save = async () => {
    if (!file) {
      setError("Choose a photo or PDF first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      track("vault_add");
      const doc = await addDocument({ file, type, name: name || label, forApp });
      toast(app ? `${doc.name} added and attached to ${oppFor(app.oppId).shortTitle}.` : `${doc.name} added to your Vault.`);
      onClose();
    } catch (e) {
      setError(e instanceof Error && /10 MB/.test(e.message) ? e.message : "We couldn’t save that file. Check your storage space and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={consent.on ? "Add a document" : "Before you add documents"}
      description={consent.on ? (app ? `It will be attached to ${oppFor(app.oppId).shortTitle}.` : "Add it once, attach it to any application in a tap.") : undefined}
    >
      {!consent.on ? (
        <DocumentsConsent type={initialType} onAgree={() => undefined} onCancel={onClose} />
      ) : full ? (
        <CoachUpsell title={`Your Vault is full (${FREE_VAULT_DOCS} documents)`} body="Free accounts keep up to 10 documents. Delete one you no longer need, or get Plus to remove the 10-document limit." />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <SelectField label="Document type" value={type} onChange={(e) => setType(e.target.value)}>
            {VAULT_TYPES.map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </SelectField>
          <TextField label="Name" placeholder={label} value={name} onChange={(e) => setName(e.target.value)} hint={meta?.why} />

          <div className="space-y-2">
            <span className="block text-sm font-[560] text-ink-2">File</span>
            <input
              ref={inputRef}
              type="file"
              accept="image/*,application/pdf"
              className="sr-only"
              id="pv-vault-file"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setError(null);
                if (f && f.size > MAX_BYTES && !f.type.startsWith("image/")) {
                  setError("That file is over 10 MB. Try a scan at a lower quality.");
                  setFile(null);
                  return;
                }
                if (f && !/^image\/|^application\/pdf$/.test(f.type)) {
                  setError("Use a photo or a PDF.");
                  setFile(null);
                  return;
                }
                setFile(f);
              }}
            />
            <label
              htmlFor="pv-vault-file"
              className="flex min-h-[72px] cursor-pointer items-center gap-3 rounded-md border-[1.5px] border-dashed border-line-strong bg-surface-2 px-4 py-3 hover:bg-surface-3"
            >
              <FileUp aria-hidden className="size-6 shrink-0 text-ink-2" strokeWidth={1.8} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-ink">{file ? file.name : "Choose a photo or PDF"}</span>
                <span className="block text-[13px] text-ink-3">
                  {file ? `${formatSize(file.size)}${file.type.startsWith("image/") ? " · we’ll shrink photos to about 300 KB" : ""}` : "Scan it flat in good light. Photos are compressed for slow networks."}
                </span>
              </span>
            </label>
            {error && (
              <p role="alert" className="flex items-center gap-1.5 text-[13px] text-danger">
                <AlertTriangle aria-hidden className="size-4" /> {error}
              </p>
            )}
          </div>

          {meta?.sensitive && (
            <Cue tone="warning" icon={<AlertTriangle aria-hidden />}>
              Sensitive document. Only attach it where the official listing asks for it, and never send it to anyone who contacts you first.
            </Cue>
          )}
          <Cue tone="neutral" icon={<Info aria-hidden />}>
            Your file is stored privately in your account and kept on this device for offline use. Our storage provider encrypts it at rest, and only your account can open it.
          </Cue>

          <Button type="submit" block loading={busy} disabled={!file}>
            Add to Vault
          </Button>
        </form>
      )}
    </Sheet>
  );
}
