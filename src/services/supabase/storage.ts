"use client";
import type { StorageService } from "../types";
import { demoStorage } from "../demo/storage";
import { supabase } from "@/lib/supabase/client";

/**
 * Vault files: a private Supabase Storage bucket ("vault"), one folder per user that only they can read
 * (storage policies), encrypted at rest. A copy is kept on this device so documents open offline.
 * Signed out (or offline): this device only.
 */
async function uid(): Promise<string | null> {
  const { data } = (await supabase()?.auth.getSession()) ?? { data: { session: null } };
  return data.session?.user.id ?? null;
}
const path = (u: string, id: string) => `${u}/${id.replace(/[^\w.-]/g, "_")}`;
const PENDING = "pv:vault:pending";
const pending = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(PENDING) || "[]") as string[];
  } catch {
    return [];
  }
};
const setPending = (ids: string[]) => {
  try {
    localStorage.setItem(PENDING, JSON.stringify([...new Set(ids)]));
  } catch {
    /* private mode */
  }
};

async function upload(u: string, id: string, file: Blob): Promise<"ok" | "too-big" | "failed"> {
  const sb = supabase();
  if (!sb) return "failed";
  const { error } = await sb.storage.from("vault").upload(path(u, id), file, { upsert: true, contentType: file.type || "application/octet-stream" });
  if (!error) return "ok";
  return /size|exceed|too large|413/i.test(error.message) ? "too-big" : "failed";
}

/** Uploads files that were saved while offline or signed out (called when the account sync starts). */
export async function flushPendingUploads() {
  const u = await uid();
  if (!u) return;
  const left: string[] = [];
  for (const id of pending()) {
    const blob = await demoStorage.get(id).catch(() => null);
    if (blob && (await upload(u, id, blob)) === "failed") left.push(id);
  }
  setPending(left);
}

export const supabaseStorage: StorageService = {
  async put(id, file) {
    if (file.size > 10 * 1024 * 1024) throw new Error("That file is over 10 MB. Try a photo instead, or a smaller PDF.");
    await demoStorage.put(id, file);
    const u = await uid();
    const result = u ? await upload(u, id, file) : "failed";
    if (result === "too-big") {
      await demoStorage.remove(id).catch(() => {});
      throw new Error("That file is over 10 MB. Try a photo instead, or a smaller PDF.");
    }
    // Offline or signed out: it's safe on this device and uploads when the account syncs next.
    if (result === "failed") setPending([...pending(), id]);
  },
  async get(id) {
    const local = await demoStorage.get(id).catch(() => null);
    if (local) return local;
    const u = await uid();
    const sb = supabase();
    if (!u || !sb) return null;
    const { data } = await sb.storage.from("vault").download(path(u, id));
    if (data) await demoStorage.put(id, data).catch(() => {});
    return data ?? null;
  },
  async remove(id) {
    await demoStorage.remove(id).catch(() => {});
    const u = await uid();
    const sb = supabase();
    setPending(pending().filter((x) => x !== id));
    if (u && sb) await sb.storage.from("vault").remove([path(u, id)]);
  },
  /** Clears this device's copies only (signing out). Server files stay until the person deletes them. */
  async clear() {
    await demoStorage.clear();
  },
};
