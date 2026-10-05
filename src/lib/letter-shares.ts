import { randomBytes } from "node:crypto";
import { adminDb } from "@/lib/collector/db";
import { SITE_URL } from "@/lib/config";
import { emailButton, emailHtml, escapeHtml, sendEmail } from "@/lib/notify";

/** Referee links (server only). Rows live in letter_shares; see supabase/migrations/0011_letter_shares.sql. */
export type ShareStatus = "not-opened" | "opened" | "changes" | "signed";

export interface ShareRow {
  token: string;
  owner: string;
  letter_id: string;
  student_name: string;
  referee_name: string;
  referee_email: string | null;
  details: unknown;
  letter_date: string;
  text: string;
  referee_text: string | null;
  note: string | null;
  status: ShareStatus;
  revoked: boolean;
  emailed_at: string | null;
  signed_at: string | null;
  updated_at: string;
  expires_at: string;
}

export const MAX_TEXT = 20_000;
export const newToken = () => randomBytes(18).toString("base64url");
export const shareLink = (token: string) => `${SITE_URL}/r/${token}`;
export const validToken = (t: string) => /^[A-Za-z0-9_-]{20,40}$/.test(t);
export const isLive = (r: Pick<ShareRow, "revoked" | "expires_at">) => !r.revoked && Date.parse(r.expires_at) > Date.now();

export async function byToken(token: string): Promise<ShareRow | null> {
  if (!validToken(token)) return null;
  const { data } = await adminDb().from("letter_shares").select("*").eq("token", token).maybeSingle();
  return (data as ShareRow | null) ?? null;
}

/** The student's view of a share (what flows back from the referee). */
export const forStudent = (r: ShareRow) => ({
  link: shareLink(r.token),
  status: r.status,
  refereeText: r.referee_text,
  note: r.note,
  signedAt: r.signed_at ? Date.parse(r.signed_at) : null,
  updatedAt: Date.parse(r.updated_at),
  expiresAt: Date.parse(r.expires_at),
  emailedAt: r.emailed_at ? Date.parse(r.emailed_at) : null,
  revoked: r.revoked,
});

export async function emailReferee(r: ShareRow, studentEmail: string | null): Promise<boolean> {
  if (!r.referee_email) return false;
  const student = escapeHtml(r.student_name || "A student");
  const body = `<p style="margin:0 0 12px">Dear ${escapeHtml(r.referee_name || "Referee")},</p>
<p style="margin:0 0 12px">${student} has prepared a draft recommendation letter for you to review. You can edit any part of it, ask for changes, or approve it and download it as a PDF on your letterhead. No account needed.</p>
${emailButton(shareLink(r.token), "Review the letter")}
<p style="margin:0;color:#4b5563">It’s your letter: please only approve it if it reflects your own view. The link works for 60 days.</p>`;
  return sendEmail({
    from: "Providia letters <letters@providia.app>",
    to: r.referee_email,
    subject: `${r.student_name || "A student"} asked you to review a recommendation letter`,
    html: emailHtml("A letter is waiting for your review", body, "Sent by Providia on behalf of the student. Reply to this email to reach them directly."),
    replyTo: studentEmail,
  });
}

export async function emailStudent(r: ShareRow, kind: "signed" | "changes"): Promise<boolean> {
  const { data } = await adminDb().auth.admin.getUserById(r.owner);
  const to = data?.user?.email;
  if (!to) return false;
  const referee = escapeHtml(r.referee_name || "Your referee");
  const body =
    kind === "signed"
      ? `<p style="margin:0 0 12px">${referee} approved your recommendation letter${r.referee_text && r.referee_text !== r.text ? " with some edits" : ""}. Their final version is now in your letter on Providia.</p>`
      : `<p style="margin:0 0 12px">${referee} asked for changes to your recommendation letter.</p>${r.note ? `<blockquote style="margin:0 0 12px;padding:8px 12px;border-left:3px solid #0b5d3b;color:#374151">${escapeHtml(r.note).replace(/\n/g, "<br>")}</blockquote>` : ""}`;
  return sendEmail({
    from: "Providia letters <letters@providia.app>",
    to,
    subject: kind === "signed" ? `${r.referee_name || "Your referee"} approved your letter` : `${r.referee_name || "Your referee"} asked for changes`,
    html: emailHtml(kind === "signed" ? "Your letter is approved" : "Your referee asked for changes", body + emailButton(`${SITE_URL}/app/letters/${encodeURIComponent(r.letter_id)}`, "Open the letter")),
  });
}
