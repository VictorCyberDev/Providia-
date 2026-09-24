"use client";
import { useMemo } from "react";
import { LETTERHEADS, type Letterhead } from "@/data/letterheads";
import { getState, setState, uid, useStore, type State } from "@/lib/store";

const selCustom = (s: State) => s.letterheads;
const selRequests = (s: State) => s.letterheadRequests;

/** The full letterhead library: the stored set plus any the team added in /admin/letterheads. */
export function useLetterheads(): Letterhead[] {
  const custom = useStore(selCustom);
  return useMemo(() => [...(custom ?? []), ...LETTERHEADS], [custom]);
}

export function useLetterheadRequests() {
  return useStore(selRequests) ?? [];
}

export function letterheadById(id: string | undefined): Letterhead | undefined {
  if (!id) return undefined;
  return (getState().letterheads ?? []).find((l) => l.id === id) ?? LETTERHEADS.find((l) => l.id === id);
}

/** A student asked for a university we don't have yet. Repeated asks bump the count. */
export function requestLetterhead(name: string) {
  const n = name.trim();
  if (!n) return;
  setState((s) => {
    const list = s.letterheadRequests ?? [];
    const hit = list.find((r) => r.name.toLowerCase() === n.toLowerCase());
    return {
      ...s,
      letterheadRequests: hit
        ? list.map((r) => (r === hit ? { ...r, count: r.count + 1, at: Date.now() } : r))
        : [{ id: uid("lhr"), name: n, at: Date.now(), count: 1 }, ...list],
    };
  });
}

export function saveLetterhead(lh: Letterhead) {
  setState((s) => {
    const list = s.letterheads ?? [];
    const exists = list.some((l) => l.id === lh.id);
    return {
      ...s,
      letterheads: exists ? list.map((l) => (l.id === lh.id ? lh : l)) : [lh, ...list],
      letterheadRequests: (s.letterheadRequests ?? []).filter((r) => r.name.toLowerCase() !== lh.institution.toLowerCase()),
    };
  });
}

export function removeLetterhead(id: string) {
  setState((s) => ({ ...s, letterheads: (s.letterheads ?? []).filter((l) => l.id !== id) }));
}
