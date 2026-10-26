import { escapeHtml, isWidget, parsePartnerKey, WIDGET_VERSION, type Widget } from "@/domain/partners/widgets";

/**
 * What a partner pastes (M24). The primary snippet is a plain iframe: no script, works anywhere HTML works, fixed height.
 * The optional second snippet adds one tiny script (embed.js) whose only job is to resize those iframes via postMessage.
 */
export const DEFAULT_HEIGHT = 520;
const TITLE: Record<Widget, string> = { opportunities: "Verified opportunities from Providia", funding: "Open funding from Providia", readiness: "Application readiness from Providia", roadmap: "Learning roadmap from Providia" };

export interface SnippetOptions { siteUrl: string; widget: string; key?: string | null; height?: number; resize?: boolean; extra?: Record<string, string> }

export function widgetUrl(o: SnippetOptions): string | null {
  if (!isWidget(o.widget)) return null;
  const q = new URLSearchParams();
  const key = parsePartnerKey(o.key ?? null);
  if (key) q.set("key", key);
  for (const [k, v] of Object.entries(o.extra ?? {})) if (/^[a-z]{2,10}$/.test(k) && /^[a-z0-9-]{1,40}$/.test(v)) q.set(k, v);
  if (o.resize) q.set("resize", "1");
  const qs = q.toString();
  return `${o.siteUrl.replace(/\/$/, "")}/embed/${WIDGET_VERSION}/${o.widget}${qs ? `?${qs}` : ""}`;
}

export function iframeSnippet(o: SnippetOptions): string | null {
  const url = widgetUrl(o);
  if (!url || !isWidget(o.widget)) return null;
  const h = Math.min(4000, Math.max(120, Math.floor(o.height ?? DEFAULT_HEIGHT)));
  return `<iframe src="${escapeHtml(url)}" title="${escapeHtml(TITLE[o.widget])}" width="100%" height="${h}" loading="lazy" referrerpolicy="no-referrer" style="border:0;max-width:100%"${o.resize ? " data-providia" : ""}></iframe>`;
}

export const scriptSnippet = (siteUrl: string): string => `<script async src="${escapeHtml(siteUrl.replace(/\/$/, ""))}/embed/${WIDGET_VERSION}/embed.js"></script>`;

/**
 * The parent-side script, served at /embed/v1/embed.js. It does exactly one thing: size iframes that carry `data-providia`.
 * It sends one hello to the Providia origin only, and accepts a resize only when the event origin is the Providia origin, the source is
 * one of those iframes' own window, and the message has the exact shape. It reads nothing from the page, sets no cookie, makes no request.
 */
export function embedScript(providiaOrigin: string): string {
  const o = JSON.stringify(providiaOrigin).replace(/</g, "\\u003c");
  return `/* Providia widget resizer v1. Only resizes iframes marked data-providia. https://providia.app/partners/widgets */
(function(){"use strict";var O=${o},MIN=120,MAX=4000;
function frames(){return Array.prototype.slice.call(document.querySelectorAll("iframe[data-providia]")).filter(function(f){try{return new URL(f.src).origin===O}catch(e){return false}})}
function hello(f){try{f.contentWindow.postMessage({type:"providia:hello",v:1},O)}catch(e){}}
function bind(f){if(f.__pv)return;f.__pv=1;f.addEventListener("load",function(){hello(f)});hello(f)}
window.addEventListener("message",function(e){
if(e.origin!==O)return;var d=e.data;if(!d||typeof d!=="object"||d.type!=="providia:resize"||d.v!==1||typeof d.height!=="number"||!isFinite(d.height))return;
var fs=frames();for(var i=0;i<fs.length;i++){if(fs[i].contentWindow===e.source){fs[i].style.height=Math.min(MAX,Math.max(MIN,Math.ceil(d.height)))+"px";fs[i].setAttribute("height",String(Math.min(MAX,Math.max(MIN,Math.ceil(d.height)))));return}}});
function init(){frames().forEach(bind)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
`;
}
