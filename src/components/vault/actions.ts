"use client";
import { trackProduct } from "@/lib/product-events";
import { toast } from "@/components/ui/Toast";
import { ws } from "@/components/workspace/actions";
import { getState, setState, uid, type Application, type VaultDoc } from "@/lib/store";
import { services } from "@/services";

export const MAX_BYTES = 10 * 1024 * 1024;
const UNDO_MS = 10_000;

/** Downscale + re-encode photos to roughly 300 KB (slow networks, small phones). */
export async function compressImage(file: Blob, target = 300_000): Promise<Blob> {
  if (typeof createImageBitmap === "undefined") return file;
  const bmp = await createImageBitmap(file);
  let scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  let q = 0.82;
  let out: Blob = file;
  for (let i = 0; i < 8; i++) {
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));
    if (b) out = b;
    if (out.size <= target) break;
    q -= 0.12;
    if (q < 0.5) {
      scale *= 0.8;
      q = 0.72;
    }
  }
  bmp.close?.();
  return out.size < file.size ? out : file;
}

export async function addDocument(input: { file: File; type: string; name: string; note?: string; forApp?: string | null }): Promise<VaultDoc> {
  const isImage = input.file.type.startsWith("image/");
  const blob = isImage ? await compressImage(input.file) : input.file;
  const id = uid("doc");
  await services.storage.put(id, blob);
  const doc: VaultDoc = {
    id,
    name: input.name.trim() || "Document",
    type: input.type,
    size: blob.size,
    mime: isImage ? blob.type || "image/jpeg" : input.file.type || "application/pdf",
    addedAt: Date.now(),
    note: input.note?.trim() || (isImage && blob !== input.file ? "Image · compressed" : undefined),
    usedIn: [],
    hasFile: true,
  };
  setState((s) => ({ ...s, vault: [doc, ...s.vault] }));
  ws.vaultLog({ action: "added", doc: doc.name });
  trackProduct("document_added", { type: input.type });
  if (input.forApp) ws.attach(input.forApp, input.type, id);
  return doc;
}

const pending = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * n19: delete immediately with a 10s Undo toast. The file is removed from every
 * draft application at once; the hard delete from IndexedDB runs after the undo window and is logged.
 */
export function deleteWithUndo(id: string) {
  const s = getState();
  const index = s.vault.findIndex((v) => v.id === id);
  const doc = s.vault[index];
  if (!doc) return;
  const otherOfType = s.vault.some((v) => v.id !== id && v.type === doc.type);
  const isAffected = (a: Application) =>
    a.status === "in-progress" || a.status === "saved"
      ? a.attachments?.[doc.type] === id || doc.usedIn.some((u) => u.appId === a.id) || (Boolean(a.checklist[doc.type]) && !a.attachments?.[doc.type] && !otherOfType)
      : false;
  const before = s.applications.filter(isAffected);
  const beforeById = new Map(before.map((a) => [a.id, a]));

  setState((st) => ({
    ...st,
    vault: st.vault.filter((v) => v.id !== id),
    applications: st.applications.map((a) => {
      if (!beforeById.has(a.id)) return a;
      const att = { ...(a.attachments ?? {}) };
      if (att[doc.type] === id || !otherOfType) delete att[doc.type];
      return { ...a, updatedAt: Date.now(), checklist: { ...a.checklist, [doc.type]: false }, attachments: att };
    }),
  }));
  ws.vaultLog({ action: "deleted", doc: doc.name });

  const n = before.length;
  const timer = setTimeout(() => {
    pending.delete(id);
    if (doc.hasFile) void services.storage.remove(id).catch(() => {});
    ws.vaultLog({ action: "hard-deleted", doc: doc.name });
  }, UNDO_MS);
  pending.set(id, timer);

  toast(`${doc.name} deleted from your Vault${n ? ` and ${n} draft${n === 1 ? "" : "s"}` : ""}.`, {
    tone: "info",
    duration: UNDO_MS,
    action: {
      label: "Undo",
      onClick: () => {
        const t = pending.get(id);
        if (t) clearTimeout(t);
        pending.delete(id);
        setState((st) => {
          const vault = [...st.vault];
          vault.splice(Math.min(index, vault.length), 0, doc);
          return {
            ...st,
            vault,
            applications: st.applications.map((a) => {
              const prev = beforeById.get(a.id);
              return prev ? { ...a, checklist: { ...a.checklist, [doc.type]: prev.checklist[doc.type] ?? false }, attachments: prev.attachments } : a;
            }),
          };
        });
        ws.vaultLog({ action: "restored", doc: doc.name });
      },
    },
  });
}

export function formatSize(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export const kindOf = (mime: string) => (mime === "application/pdf" ? "PDF" : mime.startsWith("image/") ? "Image" : "File");

/** Next document to add: missing from in-progress applications first, then common ones. */
export const SUGGESTED_NEXT = ["passport", "transcript", "cv", "jamb", "english-test"];
