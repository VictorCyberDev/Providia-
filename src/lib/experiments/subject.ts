/**
 * Who is being assigned, and in what context, derived the same way on the server render and in the exposure endpoint.
 * No localStorage: the anonymous id is a first-party cookie minted by the edge proxy (see docs/integration/experiments.md),
 * so the SSR render and the later exposure beacon see the same id. Nothing here reads the IP address.
 */
import { createHash } from "node:crypto";
import { subjectId, type AssignContext, type SubjectUnit } from "@/domain/experiments/assignment";

export const ANON_COOKIE = "pv_xid";
const ANON_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function readCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** A fresh anonymous id (what the proxy sets as the cookie value). 32 hex chars. */
export const mintAnonId = (): string => crypto.randomUUID().replace(/-/g, "");

export const validAnonId = (v: string | null | undefined): v is string => typeof v === "string" && ANON_RE.test(v);

/** The namespaced subject for an experiment's unit, or null when that unit's id is not available (never guessed). */
export function resolveSubject(unit: SubjectUnit, src: { cookieHeader?: string | null; userId?: string | null }): string | null {
  if (unit === "user") return src.userId ? subjectId("user", src.userId) : null;
  const anon = readCookie(src.cookieHeader, ANON_COOKIE);
  return validAnonId(anon) ? subjectId("anonymous", anon) : null;
}

const deviceOf = (ua: string | null): "mobile" | "tablet" | "desktop" | null => {
  if (!ua) return null;
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|android/i.test(ua)) return "mobile";
  return "desktop";
};

/** Population context from request headers: country (Vercel header or the pv_country cookie), device class, sign-in state. */
export function contextFromHeaders(headers: { get(name: string): string | null }, signedIn: boolean | null): AssignContext {
  const header = headers.get("x-vercel-ip-country") ?? readCookie(headers.get("cookie"), "pv_country");
  const country = header && /^[A-Za-z]{2}$/.test(header) ? header.toLowerCase() : null;
  return { country, device: deviceOf(headers.get("user-agent")), signedIn };
}

/** sha256(salt:subject): what is stored instead of the subject. Per-experiment salt means it cannot be joined across experiments. */
export const hashSubject = (salt: string, subject: string): string => createHash("sha256").update(`${salt}:${subject}`, "utf8").digest("hex");
