import { z } from "zod";
import { adminDb } from "@/lib/collector/db";
import { json, readBody, requireAdmin } from "@/lib/partners/http";
import { audit } from "@/lib/growth-os/jobs";
import { SITE_URL } from "@/lib/config";
import { emailButton, emailHtml, escapeHtml, sendEmail } from "@/lib/notify";

/**
 * POST {userId}: invite an EXISTING account to apply as an ambassador. The invitation is an email pointing at the public application page;
 * the person signs in with the account they already have, so no duplicate account is created. Application and approval still go through
 * the normal review. (A signed single-use token is not implemented: the email is the invitation.)
 */
export const dynamic = "force-dynamic";
const body = z.object({ userId: z.string().uuid() }).strict();

export async function POST(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const b = await readBody(request, body, 512);
  if (!b.ok) return b.response;
  const db = adminDb();
  const { data } = await db.auth.admin.getUserById(b.data.userId);
  const email = data?.user?.email;
  if (!email) return json({ ok: false, error: "not_found" }, 404);
  const { count: opted } = await db.from("email_optouts").select("*", { count: "exact", head: true }).eq("user_id", b.data.userId).eq("kind", "digest");
  if (opted) return json({ ok: false, error: "opted_out" }, 409);
  const sent = await sendEmail({
    from: "Providia <hello@providia.app>",
    to: email,
    subject: "Would you like to be a Providia ambassador?",
    html: emailHtml("An invitation from Providia", `<p style="margin:0 0 12px">You have been using Providia, and we think you could help other students find opportunities. If you would like to represent Providia at your school or community, you can apply below. It takes a few minutes and we review every application.</p>${emailButton(`${SITE_URL}/partners/ambassador?utm_source=admin_invite&utm_medium=email&utm_campaign=ambassador_invite`, "Apply to be an ambassador")}`, `Sent because you have a Providia account. ${escapeHtml("Reply to decline.")}`),
  });
  await audit(db, a.admin.email, sent ? "ambassador_invite_sent" : "ambassador_invite_failed", "user", b.data.userId);
  return json({ ok: sent });
}
