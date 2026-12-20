/**
 * Browser-safe SHA-256. This module is imported by both server and client-side
 * Today compilers, so it must not depend on Node built-ins.
 */
const SHA256_K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);

const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

function sha256Bytes(input: Uint8Array): string {
  const bitLength = input.length * 8;
  const paddedLength = Math.ceil((input.length + 9) / 64) * 64;
  const bytes = new Uint8Array(paddedLength);
  bytes.set(input);
  bytes[input.length] = 0x80;
  const view = new DataView(bytes.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);

  const h = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!, y = w[i - 2]!;
      const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
      const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let a=h[0]!, b=h[1]!, c=h[2]!, d=h[3]!, e=h[4]!, f=h[5]!, g=h[6]!, z=h[7]!;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (z + s1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      z=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
    }
    h[0]=(h[0]!+a)>>>0; h[1]=(h[1]!+b)>>>0; h[2]=(h[2]!+c)>>>0; h[3]=(h[3]!+d)>>>0;
    h[4]=(h[4]!+e)>>>0; h[5]=(h[5]!+f)>>>0; h[6]=(h[6]!+g)>>>0; h[7]=(h[7]!+z)>>>0;
  }
  return [...h].map((x) => x.toString(16).padStart(8, "0")).join("");
}

export const sha256Hex = (s: string): string => sha256Bytes(new TextEncoder().encode(s));

/** Deterministic JSON: object keys sorted, so the same data always hashes the same. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
}

export const sha256Hex = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");

/** Fingerprint of a fact: changes when its ref, value or check date changes. 32 hex characters. */
export const factFingerprint = (ref: string, value: string | null, checkedAt: string | null): string => sha256Hex(stableStringify([ref, value, checkedAt])).slice(0, 32);

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/**
 * The factual tokens of a piece of text: every number (commas stripped, leading zeros dropped), currency symbol, percent sign,
 * month name and URL. This is the unit the claim validator compares. It is deliberately about *values* (dates, amounts, counts,
 * links): those are what an AI rewrite or a bad template would corrupt or invent.
 */
export function factualTokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const url of text.match(/https?:\/\/[^\s<>"')\]]+/gi) ?? []) out.add(`url:${url.replace(/[.,;:!?]+$/, "").replace(/\/+$/, "").toLowerCase()}`);
  const noUrls = text.replace(/https?:\/\/[^\s<>"')\]]+/gi, " ");
  for (const n of noUrls.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) {
    const cleaned = n.replace(/,/g, "").replace(/\.$/, "");
    const num = Number(cleaned);
    out.add(`n:${Number.isFinite(num) ? String(num) : cleaned}`);
  }
  for (const c of noUrls.match(/[$€£₦¥₹%]/g) ?? []) out.add(`c:${c}`);
  for (const w of noUrls.toLowerCase().match(/[a-z]+/g) ?? []) {
    // "may" is also a verb: it only counts as the month when it sits next to a day number.
    if (w === "may") {
      if (/\b\d{1,2}(?:st|nd|rd|th)?\s+may\b|\bmay\s+\d{1,2}\b/i.test(noUrls)) out.add("m:may");
    } else if (MONTHS.includes(w)) out.add(`m:${w}`);
  }
  return out;
}

export const tokenSetEquals = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((t) => b.has(t));

/** Tokens of several strings, unioned. */
export function unionTokens(texts: Array<string | null | undefined>): Set<string> {
  const out = new Set<string>();
  for (const t of texts) if (t) for (const tok of factualTokens(t)) out.add(tok);
  return out;
}
