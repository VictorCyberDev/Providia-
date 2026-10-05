/** Emails to the Providia owner (support messages, reports, error alerts) through Resend. Server only. */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function emailOwner(subject: string, lines: Array<[string, string | null | undefined]>, replyTo?: string | null): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.OWNER_EMAIL;
  if (!key || !to) return false;
  const rows = lines.filter(([, v]) => v).map(([k, v]) => `<p style="margin:0 0 12px"><b>${esc(k)}</b><br>${esc(String(v)).replace(/\n/g, "<br>")}</p>`).join("");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "Providia alerts <alerts@providia.app>",
      to: [to],
      subject: subject.slice(0, 180),
      html: `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;line-height:22px;color:#1f2328">${rows}</div>`,
      ...(replyTo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyTo) ? { reply_to: replyTo } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return !!res?.ok;
}

/** Any transactional email from a providia.app address (Resend). Returns false when it couldn't be sent. */
export async function sendEmail(m: { from: string; to: string; subject: string; html: string; replyTo?: string | null; headers?: Record<string, string> }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: m.from,
      to: [m.to],
      subject: m.subject.slice(0, 180),
      html: m.html,
      ...(m.replyTo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.replyTo) ? { reply_to: m.replyTo } : {}),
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
