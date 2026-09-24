"use client";
import { actions, getState, setState, type Application, type Draft, type VaultLogEntry } from "@/lib/store";

const log = (e: Omit<VaultLogEntry, "at">) =>
  setState((s) => ({ ...s, vaultLog: [{ ...e, at: Date.now() }, ...(s.vaultLog ?? [])].slice(0, 100) }));

export const ws = {
  /** Attach a Vault document to a requirement and record it in the doc's "Used in" history. */
  attach(appId: string, reqDoc: string, vaultId: string) {
    const doc = getState().vault.find((v) => v.id === vaultId);
    if (!doc) return;
    const now = Date.now();
    setState((s) => ({
      ...s,
      applications: s.applications.map((a) =>
        a.id === appId ? { ...a, updatedAt: now, checklist: { ...a.checklist, [reqDoc]: true }, attachments: { ...(a.attachments ?? {}), [reqDoc]: vaultId } } : a,
      ),
      vault: s.vault.map((v) => (v.id === vaultId && !v.usedIn.some((u) => u.appId === appId) ? { ...v, usedIn: [...v.usedIn, { appId, at: now }] } : v)),
    }));
    log({ action: "attached", doc: doc.name, appId });
  },
  detach(appId: string, reqDoc: string) {
    const app = getState().applications.find((a) => a.id === appId);
    const vaultId = app?.attachments?.[reqDoc] ?? getState().vault.find((v) => v.type === reqDoc)?.id;
    const doc = getState().vault.find((v) => v.id === vaultId);
    setState((s) => ({
      ...s,
      applications: s.applications.map((a) => {
        if (a.id !== appId) return a;
        const att = { ...(a.attachments ?? {}) };
        delete att[reqDoc];
        return { ...a, updatedAt: Date.now(), checklist: { ...a.checklist, [reqDoc]: false }, attachments: att };
      }),
      vault: s.vault.map((v) => (v.id === vaultId ? { ...v, usedIn: v.usedIn.filter((u) => u.appId !== appId) } : v)),
    }));
    if (doc) log({ action: "detached", doc: doc.name, appId });
  },
  setChecked(appId: string, key: string, on: boolean) {
    actions.updateApplication(appId, (a) => ({ ...a, checklist: { ...a.checklist, [key]: on } }));
  },
  saveDraft(appId: string, patch: Partial<Draft>) {
    actions.updateApplication(appId, (a) => {
      const base: Draft = a.statement ?? { text: "", answers: [], aiChars: 0, updatedAt: Date.now(), savedAt: null };
      return { ...a, statement: { ...base, ...patch, updatedAt: Date.now() } };
    });
  },
  markSubmitted(appId: string) {
    actions.updateApplication(appId, (a): Application => ({ ...a, status: "submitted", submittedAt: Date.now() }));
  },
  undoSubmitted(appId: string) {
    actions.updateApplication(appId, (a): Application => ({ ...a, status: "in-progress", submittedAt: null }));
  },
  setCsat(appId: string, v: number) {
    actions.updateApplication(appId, (a) => ({ ...a, csat: v }));
  },
  markNpsAsked() {
    setState((s) => ({ ...s, feedback: { ...s.feedback, npsAskedAt: Date.now() } }));
  },
  setNps(score: number) {
    setState((s) => ({ ...s, feedback: { ...s.feedback, npsScore: score } }));
  },
  useAiDraft() {
    setState((s) => ({ ...s, plan: { ...s.plan, aiDraftsUsed: s.plan.aiDraftsUsed + 1 } }));
  },
  vaultLog: log,
};

/** NPS only after a submitted application, at most once every 90 days (n29). */
export const npsDue = (askedAt: number | null) => !askedAt || Date.now() - askedAt > 90 * 86_400_000;
