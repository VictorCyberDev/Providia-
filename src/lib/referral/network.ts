import { clientIp, networkHash, networkOf } from "@/lib/trial";

/**
 * The keyed one-way network code for a request (M23 anti-abuse). Same construction as the free-trial check (src/lib/trial.ts), so a
 * referral network code and a trial network code of the same network are equal and can be compared in the database. The address is never
 * stored or logged; only the HMAC is. Returns null when the address is unknown or no server key is configured (unknown stays unknown).
 */
export function requestNetworkHash(headers: Headers, key: string | undefined = process.env.SUPABASE_SECRET_KEY): string | null {
  if (!key) return null;
  const ip = clientIp(headers);
  const network = ip ? networkOf(ip) : null;
  return network ? networkHash(network, key) : null;
}
