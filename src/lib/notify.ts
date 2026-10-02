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
