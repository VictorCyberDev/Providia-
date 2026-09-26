import { COMPANY, PROVIDERS } from "@/lib/company";
import { DEMO_MODE } from "@/lib/config";
import type { State } from "@/lib/store";

type Receipt = State["plan"]["receipts"][number];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

/** Generates a simple, self-contained HTML receipt and triggers a download. */
export function downloadReceipt(r: Receipt, opts: { name: string; email: string; cycle: string; nextRenewal: string; date: string }) {
  const rows: Array<[string, string]> = [
    ["Receipt", r.id],
    ["Date", opts.date],
    ["Billed to", `${opts.name} · ${opts.email}`],
    ["Item", `Providia Plus · ${opts.cycle}`],
    ["Amount", r.amount],
    ["Paid with", r.method],
    ["Next renewal", opts.nextRenewal],
  ];
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Providia receipt ${esc(r.id)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 20px;color:#0d1310}h1{font-size:22px;margin:0 0 4px}p{color:#5b6660;margin:0 0 20px}table{width:100%;border-collapse:collapse}td{padding:10px 0;border-bottom:1px solid #e3e7e4}td:last-child{text-align:right;font-weight:600}small{display:block;margin-top:24px;color:#5b6660}</style></head>
<body><h1>Providia receipt</h1>${DEMO_MODE ? "<p>SAMPLE · demo build. No money was taken.</p>" : `<p>${esc(COMPANY.legalName)}${COMPANY.address ? ` · ${esc(COMPANY.address)}` : ""}</p>`}<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>
<small>Payments are handled by ${esc(PROVIDERS.payments.who)}. Providia never sees or stores your card number.${COMPANY.email("billing") ? ` Questions: ${esc(COMPANY.email("billing"))}.` : " Questions: Me › Help & support in the app."}</small></body></html>`;
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `providia-receipt-${r.id}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
