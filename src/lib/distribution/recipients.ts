import { adminDb } from "@/lib/collector/db";
import type { EmailRecipient } from "./adapters";
import type { State } from "@/lib/store";

/**
 * Digest recipients (server only). Reads exactly what src/lib/reminders.ts reads to decide who may be emailed: confirmed addresses
 * (auth), the account's consent (user_state), unsubscribe records (email_optouts) and pending deletions (account_deletions).
 * It returns facts, not a decision: the adapter applies emailDecision and records WHY anyone is skipped. Nothing about the
 * person's profile, plan or activity is read, and nothing is cached.
 */
export async function loadDigestRecipients(): Promise<EmailRecipient[]> {
  const db = adminDb();
  const users = new Map<string, { email: string; confirmed: boolean }>();
  for (let page = 1; page < 50; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    for (const u of data?.users ?? []) if (u.email) users.set(u.id, { email: u.email, confirmed: !!u.email_confirmed_at });
    if ((data?.users.length ?? 0) < 1000) break;
  }
  const [{ data: states }, { data: optouts }, { data: deleting }] = await Promise.all([
    db.from("user_state").select("user_id, state"),
    db.from("email_optouts").select("user_id, kind, at").eq("kind", "digest"),
    db.from("account_deletions").select("user_id"),
  ]);
  const gone = new Set((deleting ?? []).map((d) => d.user_id as string));
  const out = new Map((optouts ?? []).map((o) => [o.user_id as string, Date.parse(o.at as string)]));
  const people: EmailRecipient[] = [];
  for (const s of states ?? []) {
    const uid = s.user_id as string;
    const who = users.get(uid);
    if (!who) continue;
    const consent = (s.state as Partial<State>).consents?.digest;
    people.push({ uid, email: who.email, facts: { emailConfirmed: who.confirmed, deleting: gone.has(uid), consent: consent ? { on: consent.on === true, since: typeof consent.since === "number" ? consent.since : null } : undefined, optOutAt: out.get(uid) ?? null } });
  }
  return people.sort((a, b) => a.uid.localeCompare(b.uid));
}
