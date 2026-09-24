import type { GeoService } from "../types";

/**
 * Country comes from the `pv_country` cookie set by src/proxy.ts from the
 * x-vercel-ip-country header (fallback: /api/geo). The IP address itself is
 * never read, stored or logged. Locally both are empty → manual selector.
 */
export const demoGeo: GeoService = {
  async country() {
    if (typeof document === "undefined") return { country: null, source: "none" };
    const m = document.cookie.match(/(?:^|; )pv_country=([A-Z]{2})/);
    if (m) return { country: m[1]!, source: "ip" };
    try {
      const r = await fetch("/api/geo", { cache: "no-store" });
      const j = (await r.json()) as { country: string | null };
      if (j.country) return { country: j.country, source: "ip" };
    } catch {
      /* offline */
    }
    return { country: null, source: "none" };
  },
};
