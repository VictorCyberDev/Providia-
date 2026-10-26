import { createHash } from "node:crypto";
import { escapeHtml, safeText, WIDGET_VERSION, type Widget } from "@/domain/partners/widgets";
import type { WidgetModel, OpportunityRow } from "./data";

/**
 * Server-rendered widget documents (M24). Plain HTML and one small inline stylesheet: no framework runtime, no web fonts, no images,
 * no third-party requests, no cookies. Responsive (fluid, no fixed widths), accessible (landmark, headings, real links, visible focus,
 * contrast in light and dark, no colour-only meaning), under ~6 KB per page.
 *
 * Every string that did not come from this file goes through escapeHtml/safeText. Links are same-site paths built from slugs (already
 * percent-encoded), never a provider-supplied URL.
 */
const TITLE: Record<Widget, string> = { opportunities: "Checked opportunities", funding: "Open funding", readiness: "Application readiness", roadmap: "Learning roadmap" };

const CSS = `*{box-sizing:border-box}html{color-scheme:light dark}body{margin:0;padding:12px;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#fff;color:#1b1f23}
:root[data-theme=dark] body{background:#14171a;color:#e8eaed}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]) body{background:#14171a;color:#e8eaed}:root:not([data-theme=light]) a{color:#8ab4ff}:root:not([data-theme=light]) .m{color:#a9b0b7}:root:not([data-theme=light]) li{border-color:#2d3237}}
:root[data-theme=dark] a{color:#8ab4ff}:root[data-theme=dark] .m{color:#a9b0b7}:root[data-theme=dark] li{border-color:#2d3237}
h1{font-size:17px;margin:0 0 8px}ul,ol{list-style:none;margin:0;padding:0}li{padding:10px 0;border-top:1px solid #dfe3e7}li:first-child{border-top:0}
a{color:#0b57d0;text-underline-offset:2px}a:focus-visible{outline:3px solid #f5a623;outline-offset:2px;border-radius:2px}
/* WCAG 2.5.8: stand-alone links are at least 24 CSS px tall */
.t a,.f a,.n a{display:inline-block;min-height:24px;padding-block:2px;box-sizing:border-box}
.t{font-weight:600;display:block}.m{color:#4a5259;font-size:13.5px}.n{margin:8px 0 0;font-size:13.5px}
.f{margin-top:12px;padding-top:8px;border-top:1px solid #dfe3e7;font-size:12.5px;display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:space-between}
:root[data-theme=dark] .f{border-color:#2d3237}@media(prefers-color-scheme:dark){:root:not([data-theme=light]) .f{border-color:#2d3237}}
.b{display:inline-block;font-size:12.5px;font-weight:600;padding:0 6px;border:1px solid currentColor;border-radius:4px;margin-right:6px}`;

/** Resize handshake. It only ever answers a hello from the embedding page and only sends a height. `ALLOWED` is an array of validated origins (may be empty). */
export function resizeScript(allowed: readonly string[]): string {
  return `(function(){var A=${JSON.stringify([...allowed]).replace(/</g, "\\u003c")};addEventListener("message",function(e){var d=e.data;if(e.source!==parent||!d||d.type!=="providia:hello"||d.v!==1)return;if(A.length&&A.indexOf(e.origin)<0)return;if(!/^https:\\/\\/[a-z0-9.-]+(:[0-9]+)?$/.test(e.origin))return;var h=Math.ceil(document.documentElement.getBoundingClientRect().height);parent.postMessage({type:"providia:resize",v:1,height:h},e.origin)});})();`;
}
export const scriptHash = (js: string): string => createHash("sha256").update(js, "utf8").digest("base64");

const when = (iso: string) => (iso ? escapeHtml(iso) : "");
const link = (siteUrl: string, path: string, attr: string, text: string) => `<a href="${escapeHtml(siteUrl)}${escapeHtml(path)}${escapeHtml(attr)}" target="_blank" rel="noopener">${text}</a>`;

function rowHtml(r: OpportunityRow, siteUrl: string, utm: string, funding: boolean): string {
  const left = r.daysLeft === 0 ? "closes today" : r.daysLeft === 1 ? "1 day left" : `${r.daysLeft} days left`;
  return `<li><span class="t">${link(siteUrl, r.path, utm, safeText(r.title, 140))}</span><span class="m">${safeText(r.provider, 80)}${r.provider ? " · " : ""}Deadline ${when(r.deadline)} (${escapeHtml(left)})</span>${
    funding && (r.funding || r.amount) ? `<br><span class="m">${r.funding ? `<span class="b">${safeText(r.funding, 30)}</span>` : ""}${safeText(r.amount, 120)}</span>` : ""
  }${r.verifiedOn ? `<br><span class="m">Last checked ${when(r.verifiedOn)}</span>` : ""}</li>`;
}

export interface RenderOptions { siteUrl: string; key: string | null; theme: "light" | "dark" | "auto"; script?: string | null; nowIso?: string }

export function renderWidget(model: WidgetModel, o: RenderOptions): string {
  const w = model.widget;
  const utm = `?utm_source=embed&utm_medium=widget&utm_campaign=${w}${o.key ? `&utm_content=${o.key}` : ""}`;
  let body = "";
  if (model.widget === "opportunities" || model.widget === "funding") {
    body = model.rows.length
      ? `<ul>${model.rows.map((r) => rowHtml(r, o.siteUrl, utm, model.widget === "funding")).join("")}</ul>`
      : `<p class="n">No open, checked listings match right now. Providia lists only opportunities it has checked against the official source.</p>`;
    const extra = model.total > model.rows.length ? `<p class="n">${link(o.siteUrl, "/opportunities", utm, `See all ${model.total} on Providia`)}</p>` : "";
    body += extra;
    if (model.widget === "funding" && model.rows.length) body = `<p class="m">${model.fullyFunded} of ${model.total} open listings are fully funded.</p>${body}`;
  } else if (model.widget === "readiness") {
    body = model.items.length
      ? `<p class="m">Documents that the ${model.basedOn} open, checked listing${model.basedOn === 1 ? "" : "s"} with confirmed requirements ask for, most common first. Counted from the listings, not estimated.</p><ol>${model.items.map((i) => `<li><span class="t">${safeText(i.label, 80)}</span><span class="m">Asked for by ${i.count} of ${model.basedOn}</span></li>`).join("")}</ol><p class="n">${link(o.siteUrl, "/check", utm, "Check your own eligibility, free")}</p>`
      : `<p class="n">There are no open, checked listings with confirmed requirements to count right now. ${link(o.siteUrl, "/check", utm, "Check your eligibility, free")}</p>`;
  } else if (model.selected) {
    const s = model.selected;
    body = `<p class="m">${safeText(s.summary, 320)}</p><ol>${s.steps.map((st, i) => `<li><span class="t">${i + 1}. ${link(o.siteUrl, `/learn/${encodeURIComponent(st.slug)}`, utm, safeText(st.title, 120))}</span><span class="m">${escapeHtml(String(st.hours))} hours${st.optional ? " · optional" : ""}</span></li>`).join("")}</ol><p class="n">${s.published === s.total ? `All ${s.total} courses on this roadmap are published.` : `${s.published} of this roadmap's ${s.total} courses are published so far; only those are listed.`}</p>`;
  } else {
    body = model.paths.length
      ? `<ul>${model.paths.map((p) => `<li><span class="t"><a href="${escapeHtml(`/embed/${WIDGET_VERSION}/roadmap?path=${encodeURIComponent(p.id)}${o.key ? `&key=${o.key}` : ""}${o.theme !== "auto" ? `&theme=${o.theme}` : ""}${o.script ? "&resize=1" : ""}`)}">${safeText(p.title, 100)}</a></span><span class="m">${p.steps} courses</span></li>`).join("")}</ul>`
      : `<p class="n">No roadmaps are published yet.</p>`;
  }
  const theme = o.theme === "auto" ? "" : ` data-theme="${o.theme}"`;
  const script = o.script ? `<script>${o.script}</script>` : "";
  return `<!doctype html><html lang="en"${theme}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(TITLE[w])} · Providia</title><style>${CSS}</style></head><body><main aria-labelledby="h"><h1 id="h">${escapeHtml(TITLE[w])}</h1>${body}</main><footer class="f"><span>Public, source-checked data. Read only.</span>${link(o.siteUrl, "/", `?utm_source=embed&utm_medium=widget&utm_campaign=${w}`, "Powered by Providia")}</footer>${script}</body></html>`;
}

/** A plain page for limits and refusals. Same CSP, no data. */
export function renderNotice(title: string, text: string, siteUrl: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>${CSS}</style></head><body><main><h1>${escapeHtml(title)}</h1><p class="n">${escapeHtml(text)}</p></main><footer class="f"><span></span>${link(siteUrl, "/", "?utm_source=embed&utm_medium=widget&utm_campaign=notice", "Powered by Providia")}</footer></body></html>`;
}
