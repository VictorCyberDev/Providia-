"use client";
import Link from "next/link";
import { FileText, FolderLock, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { DOC_TYPES } from "@/data";
import { useStore, type Application, type State } from "@/lib/store";
import { ws } from "./actions";
import { fmtDay, type ReqState } from "./model";

const selVault = (s: State) => s.vault;

/** Options for one requirement: attach from Vault, add a new file, or mark as ready. */
export function RequirementSheet({ state, app, onClose }: { state: ReqState | null; app: Application; onClose: () => void }) {
  const vault = useStore(selVault);
  const s = state;
  const doc = s?.req.doc ?? "";
  const meta = DOC_TYPES[doc];
  const candidates = vault.filter((v) => v.type === doc);
  const others = vault.filter((v) => v.type !== doc);
  const attachedId = app.attachments?.[doc] ?? (s?.tone === "done" ? s.vaultDoc?.id : undefined);

  return (
    <Sheet open={Boolean(s)} onClose={onClose} title={s?.label ?? ""} description={s ? `${s.req.label}. ${meta?.why ?? ""}` : undefined}>
      {s && (
        <div className="space-y-5">
          {s.verify && (
            <p className="rounded-[14px] bg-warning-soft px-3.5 py-3 text-[14px] leading-5 text-warning">
              Check the official page. Our editors haven’t confirmed this requirement yet, so it only counts once you tick “I’ve checked this”.
            </p>
          )}

          <div className="space-y-2">
            <p className="text-[13px] font-[650] uppercase tracking-[0.02em] text-ink-3">From your Vault</p>
            {[...candidates, ...others].length === 0 && <p className="text-[15px] text-ink-3">Nothing in your Vault yet.</p>}
            <ul className="overflow-hidden rounded-md bg-surface-2">
              {[...candidates, ...others].map((v, i) => {
                const isAttached = v.id === attachedId;
                return (
                  <li key={v.id} className={i ? "border-t border-line" : ""}>
                    <button
                      type="button"
                      disabled={isAttached}
                      onClick={() => {
                        ws.attach(app.id, doc, v.id);
                        toast(`${v.name} attached. We’ve noted it in the document’s history.`);
                        onClose();
                      }}
                      className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-surface-3 disabled:hover:bg-transparent"
                    >
                      <FileText aria-hidden className="size-5 shrink-0 text-ink-3" strokeWidth={1.8} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-medium text-ink">{v.name}</span>
                        <span className="block text-[13px] text-ink-3">
                          Added {fmtDay(v.addedAt)}
                          {v.type !== doc ? ` · ${DOC_TYPES[v.type]?.label ?? "Other"}` : ""}
                        </span>
                      </span>
                      <span className="text-[14px] font-semibold text-accent-soft-ink">{isAttached ? "Attached" : "Attach"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex flex-col gap-2">
            <Button variant="secondary" block icon={<Plus />} href={`/app/vault?add=${doc}&app=${app.id}`}>
              Add a new file to your Vault
            </Button>
            {s.tone === "done" ? (
              <>
                {s.vaultDoc && (
                  <Button variant="quiet" block icon={<FolderLock />} href={`/app/vault/${s.vaultDoc.id}`}>
                    Open in Vault
                  </Button>
                )}
                <Button
                  variant="text"
                  block
                  onClick={() => {
                    ws.detach(app.id, doc);
                    toast("Removed from this application. It’s still in your Vault.", { tone: "info" });
                    onClose();
                  }}
                >
                  Remove from this application
                </Button>
              </>
            ) : (
              <Button
                variant="text"
                block
                onClick={() => {
                  ws.setChecked(app.id, doc, true);
                  toast("Marked as ready.");
                  onClose();
                }}
              >
                I have it outside Providia — mark as ready
              </Button>
            )}
          </div>
          {meta?.sensitive && (
            <p className="text-[13px] leading-5 text-ink-3">
              This is a sensitive document. Only attach it where the official listing asks for it. <Link href="/app/vault" className="font-semibold text-accent-soft-ink underline">How we protect it</Link>
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
