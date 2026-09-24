import type { DbService } from "../types";

/** Demo DB: namespaced localStorage. Never leaves the device. */
const NS = "pv:db:";
export const demoDb: DbService = {
  async get<T>(key: string) {
    try {
      const v = localStorage.getItem(NS + key);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  async set(key, value) {
    localStorage.setItem(NS + key, JSON.stringify(value));
  },
  async del(key) {
    localStorage.removeItem(NS + key);
  },
};
