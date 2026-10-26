/** Emails from Providia (owner alerts and transactional mail) through Brevo, or Resend until Brevo is set up. Server only. */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function emailOwner(subject: string, lines: Array<[string, string | null | undefined]>, replyTo?: string | null): Promise<boolean> {
  const to = process.env.OWNER_EMAIL;
  if (!to) return false;
  const rows = lines.filter(([, v]) => v).map(([k, v]) => `<p style="margin:0 0 12px"><b>${esc(k)}</b><br>${esc(String(v)).replace(/\n/g, "<br>")}</p>`).join("");
  return sendEmail({
    from: "Providia alerts <alerts@providia.app>",
    to,
    subject,
    html: `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;line-height:22px;color:#1f2328">${rows}</div>`,
    replyTo,
  });
}

const validEmail = (e?: string | null): e is string => !!e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** "Name <a@b.c>" → { name, email }. */
function parseFrom(from: string): { name?: string; email: string } {
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1] || undefined, email: m[2]! } : { email: from.trim() };
}

/**
 * Any transactional email from a providia.app address. Sends through Brevo when BREVO_API_KEY is set,
 * otherwise Resend (RESEND_API_KEY). Returns false when it couldn't be sent.
 */
export async function sendEmail(m: { from: string; to: string; subject: string; html: string; replyTo?: string | null; headers?: Record<string, string> }): Promise<boolean> {
  const subject = m.subject.replace(/[\r\n]+/g, " ").slice(0, 180);
  const brevo = process.env.BREVO_API_KEY;
  if (brevo) {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": brevo, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: parseFrom(m.from),
        to: [{ email: m.to }],
        subject,
        htmlContent: m.html,
        ...(validEmail(m.replyTo) ? { replyTo: { email: m.replyTo } } : {}),
        ...(m.headers ? { headers: m.headers } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    return !!res?.ok;
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: m.from,
      to: [m.to],
      subject,
      html: m.html,
      ...(validEmail(m.replyTo) ? { reply_to: m.replyTo } : {}),
      ...(m.headers ? { headers: m.headers } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return !!res?.ok;
}

/** A plain, branded email body. `body` is trusted HTML built by the caller (escape user text with escapeHtml). */
export function emailHtml(title: string, body: string, footer = ""): string {
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7">
<div style="max-width:560px;margin:0 auto;padding:24px 16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1f2328">
<p style="margin:0 0 16px;font-weight:700;font-size:18px;color:#0b5d3b">Providia</p>
<div style="background:#fff;border-radius:12px;padding:20px;font-size:15px;line-height:22px">
<h1 style="margin:0 0 12px;font-size:20px;line-height:26px">${esc(title)}</h1>
${body}
</div>
${footer ? `<p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#6b7280">${footer}</p>` : ""}
</div></body></html>`;
}

export const escapeHtml = esc;

export const emailButton = (href: string, label: string) =>
  `<p style="margin:16px 0"><a href="${esc(href)}" style="display:inline-block;background:#0b5d3b;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">${esc(label)}</a></p>`;
