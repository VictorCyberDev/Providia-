import type { AuthService } from "../types";
import { DEMO_EMAIL_CODE } from "@/lib/config";
import { demoEmail } from "./email";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const attempts = new Map<string, number>();

function nameFromEmail(email: string) {
  const local = email.split("@")[0] ?? "";
  const first = local.split(/[._-]/)[0] ?? "";
  return first ? first[0]!.toUpperCase() + first.slice(1) : "Student";
}

export const demoAuth: AuthService = {
  async requestEmailCode(email) {
    await wait(700);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, reason: "invalid" };
    const quota = await demoEmail.quota();
    if (quota === "exhausted") return { ok: false, reason: "quota" };
    attempts.set(email, 0);
    return { ok: true, resendInSec: quota === "near" ? 90 : 30 };
  },
  async verifyEmailCode(email, code) {
    await wait(600);
    const n = (attempts.get(email) ?? 0) + 1;
    attempts.set(email, n);
    if (n > 5) return { ok: false, reason: "too-many" };
    if (code !== DEMO_EMAIL_CODE) return { ok: false, reason: "wrong" };
    return { ok: true, user: { id: `u_${btoa(email).slice(0, 10)}`, email, name: nameFromEmail(email), method: "email" } };
  },
  async signInWithGoogle(account) {
    await wait(900);
    return { id: `g_${btoa(account.email).slice(0, 10)}`, email: account.email, name: account.name, method: "google" };
  },
  async signOut() {
    await wait(200);
  },
};
