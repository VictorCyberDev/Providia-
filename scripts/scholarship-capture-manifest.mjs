// Read-only scholarship evidence manifest. This does not fetch, write, seal or publish.
// Usage: node scripts/scholarship-capture-manifest.mjs transport-receipt.json archived-html-or-text
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// htmlToText and content hashing deliberately mirror the deployed collector's
// src/lib/collector/web.ts and src/domain/sources/deadline.ts at abfd049.
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };
export const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e.toLowerCase()] ?? m),
  );

/** Main readable text: drops scripts, styles, nav, header, footer, forms and asides. */
export function htmlToText(html, max = 9000) {
  const body = (html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html)
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|aside|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<[^>]+>/g, " ");
  return decode(body)
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}


const sha256 = (body) => createHash("sha256").update(body).digest("hex");
export function collectorTextHash(text) {
  return sha256(text.replace(/\s+/g, " ").trim().toLowerCase());
}
function publicHttps(raw) {
  const u = new URL(raw);
  if (u.protocol !== "https:" || !u.hostname.includes(".") || u.username || u.password || u.port ||
    u.hostname.endsWith(".local") || u.hostname.endsWith(".localhost") || /^\d+(?:\.\d+)+$/.test(u.hostname)) throw new Error("expected public HTTPS URL");
  return u;
}
export function buildReceipt(receipt, artifact) {
  if (typeof receipt.checkedAtUtc !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(receipt.checkedAtUtc) ||
    !Number.isFinite(Date.parse(receipt.checkedAtUtc)) || new Date(receipt.checkedAtUtc).toISOString() !== receipt.checkedAtUtc) {
    throw new Error("UTC transport time is required, e.g. 2026-12-03T11:13:48.640Z");
  }
  const asked = publicHttps(receipt.sourceUrl);
  let final = null;
  if (receipt.finalUrl != null) final = publicHttps(receipt.finalUrl);
  const basic = {
    sourceUrl: asked.href, finalUrl: final?.href ?? null, checkedAtUtc: receipt.checkedAtUtc,
    httpStatus: Number.isInteger(receipt.httpStatus) ? receipt.httpStatus : null,
    captureKind: receipt.captureKind ?? null, contentType: receipt.contentType ?? null,
  };
  if (basic.httpStatus !== 200 || !final || final.origin !== asked.origin) {
    return { ...basic, outcome: "hold", reason: "no successful same-origin source response", artifactByteSha256: null, collectorTextSha256: null };
  }
  if (!(artifact instanceof Uint8Array) || artifact.length < 1 || artifact.length > 2_000_000) {
    return { ...basic, outcome: "hold", reason: "no usable local evidence archive", artifactByteSha256: null, collectorTextSha256: null };
  }
  const body = new TextDecoder("utf-8", { fatal: true }).decode(artifact);
  const artifactByteSha256 = sha256(artifact);
  if (receipt.captureKind === "renderer-text" || receipt.captureKind === "renderer-dom-html") {
    return { ...basic, outcome: "review_only", reason: "browser artifact is not the collector's received response HTML",
      artifactByteSha256, collectorTextSha256: null, hashScope: "archived renderer artifact, not network response bytes" };
  }
  if (receipt.captureKind !== "response-html" || !/^text\/html(?:[ ;]|$)/i.test(basic.contentType ?? "")) {
    return { ...basic, outcome: "hold", reason: "expected recorded HTML response and transport receipt",
      artifactByteSha256, collectorTextSha256: null };
  }
  // HTML HTTP bodies are already decompressed/decoded by the capture mechanism, not packet bytes.
  const readable = htmlToText(body, 20_000);
  if (readable.length < 250) {
    return { ...basic, outcome: "hold", reason: "insufficient extracted content; do not infer official approval",
      artifactByteSha256, collectorTextSha256: null, readableCharacters: readable.length };
  }
  return {
    ...basic, outcome: "needs_fact_review", readableCharacters: readable.length, artifactByteSha256,
    collectorTextSha256: collectorTextHash(readable),
    hashScope: "archived decoded HTML text extracted and normalized using the deployed collector algorithm; not raw wire bytes",
    extractorVersion: "providia-collector-htmlToText-20000+sha256-whitespace-lowercase@abfd049",
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , transport, archive] = process.argv;
  try {
    const r = JSON.parse(readFileSync(transport, "utf8"));
    const manifest = buildReceipt(r, archive ? readFileSync(archive) : null);
    console.log(JSON.stringify(manifest, null, 2));
    if (manifest.outcome !== "needs_fact_review") process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
