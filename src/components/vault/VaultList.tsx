"use client";
import { PROVIDERS } from "@/lib/company";
import { DEMO_MODE } from "@/lib/config";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ChevronRight, FileText, FolderLock, History, Image as ImageIcon, Info, Lock, Plus, Trash2, UserRoundCheck, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Skeleton, StateView } from "@/components/ui/States";
import { Cue } from "@/components/workspace/ui";
import { fmtDay, needsGuardian, oppFor } from "@/components/workspace/model";
import { DOC_TYPES } from "@/data";
import { stagger, useVariants } from "@/lib/motion";
import { useHydrated, useStore, type State, type VaultDoc } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";
import { cn } from "@/lib/cn";
import { AddDocumentSheet } from "./AddDocumentSheet";
import { deleteWithUndo, formatSize, kindOf, SUGGESTED_NEXT } from "./actions";

const selVault = (s: State) => s.vault;
const selApps = (s: State) => s.applications;
const selProfile = (s: State) => s.profile;

export function docSubtitle(d: VaultDoc): string {
  const used = d.usedIn.length ? ` · used in ${d.usedIn.length} application${d.usedIn.length === 1 ? "" : "s"}` : "";
  const base = d.note ? (d.note.startsWith(kindOf(d.mime)) ? d.note : `${kindOf(d.mime)} · ${d.note}`) : `${kindOf(d.mime)} · ${formatSize(d.size)}`;
  return base + used;
}

export function DocIcon({ mime, className }: { mime: string; className?: string }) {
  const I = mime.startsWith("image/") ? ImageIcon : FileText;
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-2 text-ink-2", className)}>
      <I aria-hidden className="size-[19px]" strokeWidth={1.8} />
    </span>
  );
}

export function VaultList({ addType, forApp }: { addType: string | null; forApp: string | null }) {
  const hydrated = useHydrated();
  const router = useRouter();
  const vault = useStore(selVault);
  const apps = useStore(selApps);
  const profile = useStore(selProfile);
  const online = useOnline();
  const item = useVariants();
  const [add, setAdd] = useState<{ type: string | null } | null>(null);
  const [usedSheet, setUsedSheet] = useState(false);
  const [deleteSheet, setDeleteSheet] = useState(false);
  const locked = needsGuardian(profile);

  // Deep link from an application: /app/vault?add=passport&app=app_delta
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- open the add sheet once when arriving from a requirement
    if (addType && hydrated && !locked) setAdd({ type: addType });
  }, [addType, hydrated, locked]);

  const next = (() => {
    const have = new Set(vault.map((v) => v.type));
    for (const a of apps) {
      if (a.status !== "in-progress") continue;
      const req = oppFor(a.oppId).requirements.find((r) => DOC_TYPES[r.doc]?.vault && !have.has(r.doc) && !a.checklist[r.doc]);
      if (req) return { type: req.doc, why: `Needed for ${oppFor(a.oppId).shortTitle}` };
    }
    const t = SUGGESTED_NEXT.find((k) => !have.has(k));
    return t ? { type: t, why: DOC_TYPES[t]!.why } : null;
  })();

  if (!hydrated) return <VaultSkeleton />;

  const closeAdd = () => {
    setAdd(null);
    if (addType || forApp) router.replace("/app/vault");
  };

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-5 flex items-end justify-between gap-4 pt-2 lg:mb-8">
        <div>
          <h1 className="text-[34px] font-[720] leading-10 tracking-[-0.03em] text-ink">Vault</h1>
          <p className="mt-1.5 text-[16px] leading-[22px] text-ink-3">Your documents, kept private.</p>
        </div>
        {!locked && vault.length > 0 && (
          <div className="hidden lg:block">
            <Button size="md" icon={<Plus />} onClick={() => setAdd({ type: null })}>
              Add document
            </Button>
          </div>
        )}
      </header>

      <div className="flex flex-col gap-4">
        <Cue tone="accent" icon={<Lock aria-hidden />}>
          Private to your account. Delete anytime.
        </Cue>

        {!online && (
          <p role="status" className="flex items-center gap-2 rounded-[14px] bg-surface-2 px-3.5 py-3 text-[14px] leading-5 text-ink-2">
            <WifiOff aria-hidden className="size-4 shrink-0" /> You’re offline. Your documents are still here on this device.
          </p>
        )}

        {locked && (
          <div className="rounded-lg bg-surface shadow-1">
            <StateView
              compact
              icon={<UserRoundCheck />}
              tone="warning"
              title="Uploads need your guardian’s OK"
              body="Because you’re under 18, a parent or guardian approves document uploads first. Nothing is uploaded before then."
              action={<Button href="/app/me">Ask my guardian</Button>}
            />
          </div>
        )}

        {vault.length === 0 && !locked ? (
          <div className="rounded-lg bg-surface shadow-1">
            <StateView
              icon={<FolderLock />}
              tone="accent"
              title="Your Vault is empty"
              body="Add your results and ID once, then attach them to any application in a tap."
              action={
                <Button icon={<Plus />} onClick={() => setAdd({ type: next?.type ?? null })}>
                  Add document
                </Button>
              }
            />
          </div>
        ) : (
          vault.length > 0 && (
            <motion.ul variants={stagger()} initial="hidden" animate="show" className="overflow-hidden rounded-[20px] bg-surface shadow-1" aria-label="Your documents">
              {vault.map((d, i) => (
                <motion.li key={d.id} variants={item} className={i ? "border-t border-line" : ""}>
                  <Link href={`/app/vault/${d.id}`} className="flex min-h-[60px] items-center gap-3.5 px-4 py-2.5 hover:bg-surface-2">
                    <DocIcon mime={d.mime} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-[560] text-ink">{d.name}</span>
                      <span className="block text-[13px] leading-[18px] text-ink-3">{docSubtitle(d)}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
                  </Link>
                </motion.li>
              ))}
              {next && !locked && (
                <li className="border-t border-line">
                  <button type="button" onClick={() => setAdd({ type: next.type })} className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-2.5 text-left hover:bg-surface-2">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-warning-soft text-warning">
                      <Plus aria-hidden className="size-[19px]" strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-[560] text-ink">{DOC_TYPES[next.type]!.label.replace("WAEC / NECO result", "WAEC result")}</span>
                      <span className="block text-[13px] leading-[18px] text-warning">Not added · {next.why}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
                  </button>
                </li>
              )}
            </motion.ul>
          )
        )}

        {vault.length > 0 && (
          <ul className="overflow-hidden rounded-[20px] bg-surface shadow-1">
            <li>
              <button type="button" onClick={() => setUsedSheet(true)} className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-2.5 text-left hover:bg-surface-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-2 text-ink-2">
                  <History aria-hidden className="size-[19px]" strokeWidth={1.8} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-[560] text-ink">Where each file was used</span>
                  <span className="block text-[13px] leading-[18px] text-ink-3">See which applications included it</span>
                </span>
                <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
              </button>
            </li>
            <li className="border-t border-line">
              <button type="button" onClick={() => setDeleteSheet(true)} className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-2.5 text-left hover:bg-surface-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-2 text-ink-2">
                  <Trash2 aria-hidden className="size-[19px]" strokeWidth={1.8} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-[560] text-ink">Delete a document</span>
                  <span className="block text-[13px] leading-[18px] text-ink-3">Removed from all drafts immediately</span>
                </span>
                <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
              </button>
            </li>
          </ul>
        )}

        {DEMO_MODE && (
        <details className="group rounded-md px-1 text-[13px] leading-5 text-ink-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium text-ink-2">
            <Info aria-hidden className="size-4" strokeWidth={1.8} /> About this demo
          </summary>
          <p className="pb-2 pl-6">
            Demo: files stay in this browser (IndexedDB) and are not encrypted by a server yet. The sample documents have no real file behind them. In the full product, files are stored privately in the {PROVIDERS.database.where} and encrypted at rest by the storage provider.
          </p>
        </details>
        )}

        {!locked && vault.length > 0 && (
          <div className="lg:hidden">
            <Button block icon={<Plus />} onClick={() => setAdd({ type: null })}>
              Add document
            </Button>
          </div>
        )}
      </div>

      <AddDocumentSheet open={Boolean(add)} onClose={closeAdd} initialType={add?.type} forApp={forApp} />

      <Sheet open={usedSheet} onClose={() => setUsedSheet(false)} title="Where each file was used" description="Every time you attach a document, we note it here.">
        <ul className="space-y-4">
          {vault.map((d) => (
            <li key={d.id}>
              <p className="text-[15px] font-semibold text-ink">{d.name}</p>
              {d.usedIn.length ? (
                <ul className="mt-1 space-y-1">
                  {d.usedIn.map((u) => (
                    <li key={u.appId} className="text-[14px] text-ink-2">
                      <Link href={`/app/applications/${u.appId}`} className="underline-offset-2 hover:underline">
                        {appName(apps, u.appId)}
                      </Link>{" "}
                      · {fmtDay(u.at)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[14px] text-ink-3">Not used in any application yet</p>
              )}
            </li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={deleteSheet} onClose={() => setDeleteSheet(false)} title="Delete a document" description="It’s removed from all drafts immediately. You’ll have 10 seconds to undo.">
        <ul className="overflow-hidden rounded-md bg-surface-2">
          {vault.map((d, i) => (
            <li key={d.id} className={i ? "border-t border-line" : ""}>
              <button
                type="button"
                onClick={() => {
                  setDeleteSheet(false);
                  deleteWithUndo(d.id);
                }}
                className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-surface-3"
              >
                <DocIcon mime={d.mime} className="bg-surface" />
                <span className="min-w-0 flex-1 text-[15px] font-medium text-ink">{d.name}</span>
                <span className="text-[14px] font-semibold text-danger">Delete</span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}

export const appName = (apps: State["applications"], appId: string) => {
  const a = apps.find((x) => x.id === appId);
  return a ? oppFor(a.oppId).shortTitle : "A removed application";
};

function VaultSkeleton() {
  return (
    <div className="mx-auto max-w-2xl" aria-busy="true" aria-label="Loading your Vault">
      <div className="mb-5 pt-2">
        <Skeleton className="h-10 w-32" />
        <Skeleton className="mt-2.5 h-5 w-64" />
      </div>
      <Skeleton className="mb-4 h-11 w-full rounded-[14px]" />
      <div className="overflow-hidden rounded-[20px] bg-surface shadow-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3.5 px-4 py-3">
            <Skeleton className="size-9 rounded-[11px]" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3.5 w-3/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
