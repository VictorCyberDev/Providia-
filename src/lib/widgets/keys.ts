import { call, widgetRpc, type Rpc } from "@/lib/partners/rpc";
import { isValidOrigin, parsePartnerKey, type Widget } from "@/domain/partners/widgets";

/**
 * Public partner keys (M24). A key is attribution plus limits, nothing more: it grants no read beyond anonymous access and no write.
 * Lookups are cached in memory for a minute (and unknown keys for 30 seconds) so a popular page does not hit the database per load.
 */
export interface PartnerKeyConfig {
  key: string;
  label: string;
  allowedOrigins: string[];
  ratePerMin: number;
  dailyCap: number;
  status: "active" | "suspended";
}
export interface KeyDirectory {
  lookup(key: string): Promise<PartnerKeyConfig | null>;
  /** Counts one load; false when the key's daily cap is reached or the key is not active. */
  recordLoad(key: string, widget: Widget): Promise<boolean>;
}

/** Validate what the database returned. Anything malformed is treated as an unknown key, never trusted. */
export function parseKeyConfig(raw: unknown): PartnerKeyConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const key = typeof r.key === "string" ? parsePartnerKey(r.key) : null;
  if (!key) return null;
  const origins = Array.isArray(r.allowedOrigins) ? r.allowedOrigins.filter((o): o is string => typeof o === "string" && isValidOrigin(o)).slice(0, 10) : [];
  const rate = typeof r.ratePerMin === "number" && r.ratePerMin >= 1 && r.ratePerMin <= 600 ? Math.floor(r.ratePerMin) : 60;
  const cap = typeof r.dailyCap === "number" && r.dailyCap >= 1 ? Math.floor(r.dailyCap) : 50_000;
  return { key, label: typeof r.label === "string" ? r.label.slice(0, 120) : "", allowedOrigins: origins, ratePerMin: rate, dailyCap: cap, status: r.status === "suspended" ? "suspended" : "active" };
}

export function databaseKeys(rpcFactory: () => Promise<Rpc> = widgetRpc, now: () => number = Date.now): KeyDirectory {
  const cache = new Map<string, { at: number; value: PartnerKeyConfig | null }>();
  let rpc: Promise<Rpc> | null = null;
  const door = () => (rpc ??= rpcFactory());
  return {
    async lookup(key) {
      const hit = cache.get(key);
      if (hit && now() - hit.at < (hit.value ? 60_000 : 30_000)) return hit.value;
      let value: PartnerKeyConfig | null = null;
      try {
        value = parseKeyConfig(await call(await door(), "widget_key_lookup", { p_key: key }));
      } catch {
        value = null; // backend unavailable: the widget still works anonymously
      }
      if (cache.size > 2_000) cache.clear();
      cache.set(key, { at: now(), value });
      return value;
    },
    async recordLoad(key, widget) {
      try {
        return (await call<boolean>(await door(), "widget_record_load", { p_key: key, p_widget: widget })) === true;
      } catch {
        return true; // counting failed: serving a public read-only page is not blocked by a failed counter
      }
    },
  };
}

/** Used when Supabase is not configured (local development, previews): every key is unknown, widgets serve anonymously. */
export const noKeys: KeyDirectory = { lookup: async () => null, recordLoad: async () => true };
