import { createHmac } from "node:crypto";
import { isIP } from "node:net";

/**
 * One free trial per network (server only). We never store an address: only a keyed one-way code of the network
 * (the full IPv4 address, or the IPv6 /64 a home or phone connection is given), made with a server-only key.
 */

/** The visitor's address as Vercel reports it (x-real-ip, else the first x-forwarded-for entry). */
export function clientIp(h: Headers): string | null {
  const real = h.get("x-real-ip")?.trim();
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = real || fwd || "";
  return isIP(ip) ? ip : null;
}

/** The network an address belongs to: IPv4 as is, IPv6 cut to its /64 (one connection can rotate within it). */
export function networkOf(ip: string): string | null {
  const v = isIP(ip);
  if (v === 4) return ip;
  if (v !== 6) return null;
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1]!;
  const [head = "", tail = ""] = ip.toLowerCase().split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const groups = [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b].map((g) => g.replace(/^0+(?=.)/, ""));
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/** Keyed one-way code of a network. Same network → same code; the address can't be read back from it. */
export function networkHash(network: string, key: string): string {
  return createHmac("sha256", key).update(`providia-trial-network:${network}`).digest("hex");
}
