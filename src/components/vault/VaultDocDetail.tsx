"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, ChevronRight, Download, FileQuestion, FileText, History, Lock, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SampleTag } from "@/components/ui/Badge";
import { Skeleton, StateView } from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { Cue, SubHeader } from "@/components/workspace/ui";
import { fmtDay } from "@/components/workspace/model";
import { DOC_TYPES } from "@/data";
import { useHydrated, useStore, type State } from "@/lib/store";
import { services } from "@/services";
import { deleteWithUndo, formatSize, kindOf } from "./actions";
import { appName } from "./VaultList";

const selVault = (s: State) => s.vault;
const selApps = (s: State) => s.applications;

/** 6.7 — Document + where it was used. */
export function VaultDocDetail({ id }: { id: string }) {
  const hydrated = useHydrated();
  const router = useRouter();
  const doc = useStore(selVault).find((v) => v.id === id);
  const apps = useStore(selApps);
  const [blob, setBlob] = useState<{ url: string; blob: Blob } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!hydrated) return;
    let url: string | null = null;
    let live = true;
    services.storage
      .get(id)
      .then((b) => {
        if (!live) return;
        if (b) {
          url = URL.createObjectURL(b);
          setBlob({ url, blob: b });
        }
      })
      .catch(() => live && setFailed(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, hydrated]);

  if (!hydrated)
    return (
      <div className="mx-auto max-w-xl space-y-4" aria-busy="true" aria-label="Loading document">
        <Skeleton className="h-[60px] w-full rounded-none lg:rounded-md" />
        <Skeleton className="aspect-[4/3] w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-[20px]" />
      </div>
    );

  if (!doc)
    return (
      <div className="mx-auto max-w-xl">
        <SubHeader title="Document" back="/app/vault" />
        <StateView icon={<FileQuestion />} title="This document isn’t in your Vault" body="It may have been deleted. If you just deleted it, you can still undo from the message at the bottom." action={<Button href="/app/vault">Back to Vault</Button>} />
      </div>
    );

  const meta = DOC_TYPES[doc.type];
  const isImage = doc.mime.startsWith("image/");
  const download = () => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = blob.url;
    a.download = `${doc.name}.${doc.mime === "application/pdf" ? "pdf" : "jpg"}`;
    a.click();
    toast("Downloaded to this device.");
  };

  return (
    <div className="mx-auto max-w-xl">
      <SubHeader title={doc.name} subtitle={`${meta && meta.label !== doc.name && !meta.label.startsWith(doc.name) ? `${meta.label} · ` : ""}${kindOf(doc.mime)} · ${formatSize(doc.size)}`} back="/app/vault" />
      <div className="flex flex-col gap-4">
        <div className="grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-surface shadow-1">
          {loading ? (
            <Skeleton className="size-full rounded-none" />
          ) : blob && isImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL from IndexedDB
            <img src={blob.url} alt={`Preview of ${doc.name}`} className="size-full object-contain" />
          ) : blob ? (
            <iframe src={blob.url} title={`Preview of ${doc.name}`} className="size-full border-0" />
          ) : (
            <div className="flex flex-col items-center gap-3 px-6 text-center">
              <span className="grid size-16 place-items-center rounded-[18px] bg-surface-2 text-ink-3">
                <FileText aria-hidden className="size-8" strokeWidth={1.6} />
              </span>
              <p className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                Sample document <SampleTag />
              </p>
              <p className="max-w-xs text-[13px] leading-5 text-ink-3">{failed ? "We couldn’t open the file on this device." : "This sample has no real file behind it. Documents you add show a preview here."}</p>
            </div>
          )}
        </div>

        <Cue tone="accent" icon={<Lock aria-hidden />}>
          Encrypted. Only you can see this. Delete anytime.
        </Cue>
        {meta?.sensitive && (
          <Cue tone="warning" icon={<AlertTriangle aria-hidden />}>
            Sensitive document. Only attach it where the official listing asks for it. Never send it to anyone who contacts you first.
          </Cue>
        )}

        <ul className="overflow-hidden rounded-[20px] bg-surface shadow-1">
          <li className="flex min-h-[60px] items-start gap-3.5 px-4 py-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-2 text-ink-2">
              <History aria-hidden className="size-[19px]" strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1 py-1">
              <span className="block text-[16px] font-[560] text-ink">
                {doc.usedIn.length ? `Used in ${doc.usedIn.length} application${doc.usedIn.length === 1 ? "" : "s"}` : "Not used in any application yet"}
              </span>
              {doc.usedIn.map((u) => (
                <Link key={u.appId} href={`/app/applications/${u.appId}`} className="mt-0.5 flex min-h-8 items-center gap-1 text-[13px] leading-[18px] text-ink-3 hover:text-ink">
                  {appName(apps, u.appId)} · {fmtDay(u.at)}
                  <ChevronRight aria-hidden className="size-3.5" />
                </Link>
              ))}
            </span>
          </li>
          <li className="border-t border-line">
            <button type="button" onClick={download} disabled={!blob} className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-2.5 text-left hover:bg-surface-2 disabled:hover:bg-transparent">
              <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-2 text-ink-2">
                <Download aria-hidden className="size-[19px]" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-[560] text-ink">Download</span>
                {!blob && !loading && <span className="block text-[13px] text-ink-3">Nothing to download for a sample</span>}
              </span>
            </button>
          </li>
          <li className="border-t border-line">
            <button
              type="button"
              onClick={() => {
                deleteWithUndo(doc.id);
                router.push("/app/vault");
              }}
              className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-2.5 text-left hover:bg-surface-2"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-danger-soft text-danger">
                <Trash2 aria-hidden className="size-[19px]" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-[560] text-danger">Delete document</span>
                <span className="block text-[13px] text-ink-3">Removed from all drafts immediately. Undo for 10 seconds.</span>
              </span>
            </button>
          </li>
        </ul>
        <p className="px-1 text-[13px] text-ink-3">Added {fmtDay(doc.addedAt)}{doc.note ? ` · ${doc.note}` : ""}</p>
      </div>
    </div>
  );
}
