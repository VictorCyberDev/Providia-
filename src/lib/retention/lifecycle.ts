export type LifecycleSignalKind =
  | "deadline-near"
  | "deadline-changed"
  | "opened"
  | "cycle-reopened"
  | "eligibility-changed"
  | "material-change";

export interface LifecycleSignal {
  kind: LifecycleSignalKind;
  opportunityId: string;
  programmeName: string;
  href: string;
  observedAt: number;
  evidenceId: string;
  detail: string;
  saved: boolean;
  applicationTracked: boolean;
  warning?: boolean;
}

export interface LifecycleNoticeDraft {
  id: string;
  at: number;
  kind: "deadline" | "nudge" | "system";
  title: string;
  body: string;
  href: string;
  dedupeKey: string;
  signalKind: LifecycleSignalKind;
}

const normalise = (value: string) => value.trim().replace(/\s+/g, " ");

export function lifecycleDedupeKey(signal: LifecycleSignal): string {
  return [signal.kind, signal.opportunityId, signal.evidenceId].map(normalise).join(":");
}

export function compileLifecycleNotice(signal: LifecycleSignal): LifecycleNoticeDraft | null {
  if (!signal.saved && !signal.applicationTracked) return null;
  if (!normalise(signal.opportunityId) || !normalise(signal.href) || !normalise(signal.detail) || !normalise(signal.evidenceId)) return null;

  const prefix = signal.warning ? "Saved warning listing" : signal.programmeName;
  const copy = (() => {
    switch (signal.kind) {
      case "deadline-near":
        return { kind: "deadline" as const, title: `Deadline approaching · ${prefix}`, body: signal.detail };
      case "deadline-changed":
        return { kind: "deadline" as const, title: `Deadline changed · ${prefix}`, body: signal.detail };
      case "opened":
        return { kind: "system" as const, title: `Applications opened · ${prefix}`, body: signal.detail };
      case "cycle-reopened":
        return { kind: "system" as const, title: `New cycle available · ${prefix}`, body: signal.detail };
      case "eligibility-changed":
        return { kind: "system" as const, title: `Eligibility information changed · ${prefix}`, body: signal.detail };
      case "material-change":
        return { kind: "system" as const, title: `Important listing change · ${prefix}`, body: signal.detail };
    }
  })();

  const dedupeKey = lifecycleDedupeKey(signal);
  return {
    id: `life:${dedupeKey}`,
    at: signal.observedAt,
    kind: copy.kind,
    title: copy.title,
    body: copy.body,
    href: signal.href,
    dedupeKey,
    signalKind: signal.kind,
  };
}

export function compileLifecycleNotices(signals: LifecycleSignal[]): LifecycleNoticeDraft[] {
  const byKey = new Map<string, LifecycleNoticeDraft>();
  for (const signal of signals) {
    const notice = compileLifecycleNotice(signal);
    if (!notice) continue;
    const current = byKey.get(notice.dedupeKey);
    if (!current || notice.at > current.at) byKey.set(notice.dedupeKey, notice);
  }
  return [...byKey.values()].sort((a, b) => b.at - a.at || a.dedupeKey.localeCompare(b.dedupeKey));
}
