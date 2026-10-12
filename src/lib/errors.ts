import { createHash } from "node:crypto";
import { adminDb } from "@/lib/collector/db";
import { emailOwner } from "@/lib/notify";

/**
 * Records an error (browser or server) in Supabase and emails the owner the first time a given error
 * appears in a 6-hour window, so one bug doesn't flood the inbox. Deployment identity is recorded
 * when Vercel provides it so regressions can be correlated with a release instead of guessed from time.
 */
export async function recordError(e: { source: "client" | "server"; message: string; stack?: string | null; path?: string | null; digest?: string | null; ua?: string | null }) {
  if (!process.env.SUPABASE_SECRET_KEY) return;
  const message = e.message.slice(0, 500);
  const hash = createHash("sha1").update(`${e.source}|${message}|${(e.path ?? "").replace(/[0-9a-f-]{8,}/gi, ":id")}`).digest("hex").slice(0, 16);
  const deploymentId = process.env.VERCEL_DEPLOYMENT_ID?.slice(0, 128) ?? null;
  const gitSha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 64) ?? null;
  const db = adminDb();
  const since = new Date(Date.now() - 6 * 3_600_000).toISOString();
  const { count } = await db.from("error_events").select("id", { count: "exact", head: true }).eq("hash", hash).gte("at", since);
  await db.from("error_events").insert({
    hash,
    source: e.source,
    message,
    stack: e.stack?.slice(0, 4000) ?? null,
    path: e.path?.slice(0, 300) ?? null,
    digest: e.digest ?? null,
    ua: e.ua?.slice(0, 300) ?? null,
    deployment_id: deploymentId,
    git_sha: gitSha,
  });
  if (!count) {
    await emailOwner(`Error on providia.app: ${message.slice(0, 90)}`, [
      ["Where", `${e.source === "server" ? "Server" : "Browser"} · ${e.path ?? "unknown page"}`],
      ["Error", message],
      ["Deployment", deploymentId],
      ["Git SHA", gitSha],
      ["Digest", e.digest],
      ["Browser", e.ua],
      ["Stack", e.stack?.slice(0, 1500)],
      ["Note", "You'll get one email per distinct error every 6 hours. All occurrences are in Supabase table error_events."],
    ]);
  }
}
