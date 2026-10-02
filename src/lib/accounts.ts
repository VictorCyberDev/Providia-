import { adminDb } from "@/lib/collector/db";

/**
 * Deletes accounts whose 30-day grace period has ended: their Vault files, then the auth user (which
 * cascades to the profile, synced data, consents, referrals, AI usage and the deletion record).
 */
export async function purgeDeletedAccounts(): Promise<number> {
  const db = adminDb();
  const { data: due } = await db.from("account_deletions").select("user_id").lt("purge_after", new Date().toISOString()).limit(50);
  let done = 0;
  for (const { user_id } of due ?? []) {
    const { data: files } = await db.storage.from("vault").list(user_id, { limit: 1000 });
    if (files?.length) await db.storage.from("vault").remove(files.map((f) => `${user_id}/${f.name}`));
    await db.from("inbox").update({ email: null, user_id: null }).eq("user_id", user_id);
    const { error } = await db.auth.admin.deleteUser(user_id);
    if (!error) done++;
  }
  return done;
}
