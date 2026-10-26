import { expect, test } from "@playwright/test";
import { gzipSync } from "node:zlib";
import { safeFetch, validatePublicUrl, type Resolver, type Transport, type TransportResponse } from "../../src/lib/sources/safe-fetch";
import { isBlockedIp } from "../../src/lib/sources/ip-policy";
import { evidenceUrlProblem } from "../../src/lib/sources/corrections";

/**
 * Security review: parser-differential and unicode tricks against the SSRF-safe fetcher, plus the other places a scraped or user-supplied URL could
 * reach a server-side fetch. Extends tests/unit/source-safe-fetch.spec.ts (which covers the IP table, DNS rebinding, redirects, size, deadline).
 */
const PUBLIC = "93.184.216.34";
async function* chunks(parts: Uint8Array[]): AsyncGenerator<Uint8Array> {
  for (const p of parts) yield p;
}
const resp = (body: Uint8Array, headers: Record<string, string> = {}): TransportResponse => ({ status: 200, headers: { "content-type": "text/html", ...headers }, body: chunks([body]), destroy: () => undefined });

test.describe("URL parser tricks: what the validator accepts is exactly what would be connected to", () => {
  const MUST_REFUSE = [
    "https://user@127.0.0.1/", "https://example.org@127.0.0.1/", "https://example.org:443@127.0.0.1/", "https://127.0.0.1#@example.org/", "https://127.0.0.1\\@example.org/", "https://127.0.0.1?@example.org/",
    "https://１２７.０.０.１/", "https://①②⑦.0.0.1/", "https://127。0。0。1/", "https://127．0．0．1/", "https://０x7f.1/", "https://0x7f.0x0.0x0.0x1/", "https://0177.0.0.1./", "https://127.0.0.1./",
    "https://[0:0:0:0:0:ffff:7f00:1]/", "https://[::ffff:127.1]/", "https://[0::0]/", "https://[::]/", "https://[::127.0.0.1]/", "https://[2002:7f00:0001::]/", "https://[fe80::1%25eth0]/",
    "https://169.254.169.254/", "https://169.254.169.254.:443/", "https://[fd00:ec2::254]/", "https://metadata.google.internal./", "https://metadata/", "https://instance-data/",
    "https://localhost:443@evil.example/", "https://LOCALHOST/", "https://LocalHost./", "https://a.b.localhost/", "https://x.LOCAL/",
    "ftp://example.org/", "file:///etc/passwd", "gopher://example.org/", "javascript:alert(1)", "data:text/html,x", "http://example.org/",
    "https://example.org:8443/", "https://example.org:0/", "https://example.org:65535/", "https://example.org:22/",
    "https://", "https:///etc/passwd", "https://.", "https://..", "https://-", "https://exa mple.org/", "https://example.org\u0000.evil.com/", "https://%31%32%37.0.0.1/", "https://%6c%6f%63%61%6c%68%6f%73%74/",
  ];
  for (const u of MUST_REFUSE) {
    test(`refuses ${JSON.stringify(u)}`, () => {
      const r = validatePublicUrl(u);
      if (r.ok) throw new Error(`accepted; would connect to host "${r.url.hostname}" (${r.url.href})`);
      expect(r.ok).toBe(false);
    });
  }

  test("what is accepted names a registrable-looking public host, and the URL class normalises it the same way the transport will use it", () => {
    for (const u of ["https://example.org/a/b?x=1", "https://EXAMPLE.org./", "https://sub.example.co.uk/path#frag", "https://xn--bcher-kva.org/", "https://bücher.org/", "https:example.org", "https:/example.org"]) {
      const r = validatePublicUrl(u);
      expect(r.ok, u).toBe(true);
      if (r.ok) {
        expect(r.url.hostname).toMatch(/^[a-z0-9.-]+$/); // punycode / lower-case: no unicode digit or dot lookalike survives parsing
        expect(r.url.username + r.url.password).toBe("");
        expect(r.url.port).toBe("");
      }
    }
  });

  test("a hostname made of unicode digits or dots is folded by the URL parser before the checks, so it cannot slip past as 'a name'", () => {
    for (const u of ["https://１２７.０.０.１/", "https://127。0。0。1/", "https://①②⑦.0.0.1/"]) {
      const parsed = new URL(u);
      expect(isBlockedIp(parsed.hostname) || /^[\d.]+$/.test(parsed.hostname) === false || validatePublicUrl(u).ok === false).toBe(true);
      expect(validatePublicUrl(u).ok, u).toBe(false);
    }
  });
});

test.describe("response handling: content tricks do not become page content", () => {
  const resolver: Resolver = async () => [{ address: PUBLIC, family: 4 }];
  const rig = (r: TransportResponse): Transport => async () => r;

  test("a gzip body sent despite 'Accept-Encoding: identity' is NOT inflated (no gzip bomb), and is counted at its on-the-wire size", async () => {
    const bomb = gzipSync(Buffer.alloc(50_000_000, 0x61)); // 50 MB of 'a' compresses to about 50 KB
    expect(bomb.length).toBeLessThan(100_000);
    const r = await safeFetch("https://example.org/", { resolver, transport: rig(resp(new Uint8Array(bomb), { "content-encoding": "gzip" })), maxBytes: 1_500_000 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.bytes).toBe(bomb.length);
      expect(r.body.length).toBeLessThan(200_000); // never 50 million characters
    }
  });

  test("the request asks for identity encoding and sends no cookies or credentials", async () => {
    let seen: Record<string, string> = {};
    await safeFetch("https://example.org/", { resolver, transport: async (req) => ((seen = req.headers), resp(new TextEncoder().encode("<html>ok</html>"))) });
    expect(seen["Accept-Encoding"]).toBe("identity");
    expect(Object.keys(seen).map((k) => k.toLowerCase())).not.toEqual(expect.arrayContaining(["cookie"]));
    expect(Object.keys(seen).map((k) => k.toLowerCase())).not.toContain("authorization");
  });

  test("a body declared small but streamed large is cut at the cap, and an endless body at the deadline", async () => {
    async function* endless(): AsyncGenerator<Uint8Array> {
      while (true) yield new Uint8Array(64 * 1024).fill(97);
    }
    const r = await safeFetch("https://example.org/", { resolver, transport: async () => ({ status: 200, headers: { "content-type": "text/html", "content-length": "10" }, body: endless(), destroy: () => undefined }), maxBytes: 200_000, timeoutMs: 2_000 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(["body_too_large", "timeout"]).toContain(r.reason);
  });

  test("a redirect to the cloud metadata address, to a private name, or to a different scheme dies at the redirect, whatever the status code", async () => {
    for (const status of [301, 302, 303, 307, 308]) {
      for (const to of ["http://169.254.169.254/latest/meta-data/", "https://169.254.169.254/", "https://localhost/admin", "file:///etc/passwd", "https://[::1]/", "https://metadata.google.internal/computeMetadata/v1/", "gopher://127.0.0.1:6379/_FLUSHALL"]) {
        const r = await safeFetch("https://example.org/", { resolver, transport: async () => ({ status, headers: { location: to }, body: chunks([]), destroy: () => undefined }) });
        expect(r.ok, `${status} -> ${to}`).toBe(false);
      }
    }
  });

  test("a hostname that resolves to a private address through a CNAME-style answer set is refused even if it also has a public address", async () => {
    const mixed: Resolver = async () => [{ address: PUBLIC, family: 4 }, { address: "169.254.169.254", family: 4 }];
    const r = await safeFetch("https://rebind.org/", { resolver: mixed, transport: async () => { throw new Error("must not connect"); } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("blocked_address");
  });
});

test.describe("user-supplied URLs that are stored (corrections) are never fetched, and the stored form is constrained", () => {
  test("evidence URLs: https only, no credentials, no port, no IP or internal host, bounded length", () => {
    for (const bad of ["http://example.org/x", "https://u:p@example.org/", "https://example.org:8443/", "https://127.0.0.1/", "https://[::1]/", "https://2130706433/", "https://localhost/", "https://x.internal/", "https://intranet/", "javascript:alert(1)", "data:text/html,x", "https://example.org/" + "a".repeat(600)]) {
      expect(evidenceUrlProblem(bad), bad).not.toBeNull();
    }
    expect(evidenceUrlProblem("https://www.chevening.org/scholarship/nigeria/")).toBeNull();
  });
});
