import type { StorageService } from "../types";

/** Demo document storage: IndexedDB in this browser only. */
const DB = "providia-vault";
const STORE = "files";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const demoStorage: StorageService = {
  async put(id, file) {
    await tx("readwrite", (s) => s.put(file, id));
  },
  async get(id) {
    const v = await tx<Blob | undefined>("readonly", (s) => s.get(id) as IDBRequest<Blob | undefined>);
    return v ?? null;
  },
  async remove(id) {
    await tx("readwrite", (s) => s.delete(id));
  },
  async clear() {
    await tx("readwrite", (s) => s.clear());
  },
};
